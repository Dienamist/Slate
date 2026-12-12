"""Tests for omarchy/plugin/bin/slate against an in-process fake GitHub (stdlib only).

Run: python3 -m unittest discover -s omarchy -p 'test_*.py'
"""

from __future__ import annotations

import base64
import importlib.machinery
import importlib.util
import io
import json
import os
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import threading
import unittest
import urllib.parse
from contextlib import redirect_stdout
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.dont_write_bytecode = True  # importing bin/slate must not leave a __pycache__ in the plugin
HERE = Path(__file__).resolve().parent
PLUGIN = HERE / "plugin"
SCRIPT = PLUGIN / "bin" / "slate"


class FakeGitHub:
    """Just enough of the REST API: branch ref (ETag/304), contents GET (ETag/304) and PUT (sha check)."""

    def __init__(self):
        self.files: dict[str, str] = {}
        self.head = 0
        self.commits: list[str] = []
        self.requests: list[str] = []
        self.before_put = None  # hook(path) run before a PUT is applied: simulates another device

    def sha(self, path: str) -> str | None:
        return None if path not in self.files else f"{abs(hash(self.files[path])):x}"

    def commit(self, path: str, text: str | None, message: str = "external") -> None:
        if text is None:
            self.files.pop(path, None)
        else:
            self.files[path] = text
        self.head += 1
        self.commits.append(message)

    def serve(self):
        fake = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):  # silence
                pass

            def send(self, code, body=None, etag=None):
                data = json.dumps(body).encode() if body is not None else b""
                self.send_response(code)
                if etag:
                    self.send_header("ETag", etag)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def do_GET(self):
                u = urllib.parse.urlparse(self.path)
                fake.requests.append(f"GET {u.path}")
                assert self.headers["Authorization"] == "Bearer test-token"
                if u.path == "/repos/o/notes":
                    return self.send(200, {"private": True, "permissions": {"push": True}})
                if u.path == "/repos/o/notes/git/ref/heads/main":
                    etag = f'"h{fake.head}"'
                    if self.headers.get("If-None-Match") == etag:
                        return self.send(304)
                    return self.send(200, {"object": {"sha": f"c{fake.head:040d}"}}, etag)
                if u.path.startswith("/repos/o/notes/contents/"):
                    p = urllib.parse.unquote(u.path[len("/repos/o/notes/contents/") :])
                    if p not in fake.files:
                        return self.send(404, {"message": "Not Found"})
                    etag = f'"{fake.sha(p)}"'
                    if self.headers.get("If-None-Match") == etag:
                        return self.send(304)
                    content = base64.b64encode(fake.files[p].encode()).decode()
                    # GitHub wraps base64 at 60 chars
                    content = "\n".join(content[i : i + 60] for i in range(0, len(content), 60))
                    return self.send(200, {"content": content, "sha": fake.sha(p)}, etag)
                self.send(404, {"message": "no route"})

            def do_PUT(self):
                u = urllib.parse.urlparse(self.path)
                fake.requests.append(f"PUT {u.path}")
                p = urllib.parse.unquote(u.path[len("/repos/o/notes/contents/") :])
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                if fake.before_put:
                    hook, fake.before_put = fake.before_put, None
                    hook(p)
                if body.get("sha") != fake.sha(p):
                    return self.send(409, {"message": "sha does not match"})
                fake.commit(p, base64.b64decode(body["content"]).decode(), body["message"])
                return self.send(200, {"content": {"sha": fake.sha(p)}, "commit": {"sha": f"c{fake.head:040d}"}})

        server = ThreadingHTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        return server


def load_module(env: dict):
    os.environ.update(env)
    loader = importlib.machinery.SourceFileLoader("slate_mod", str(SCRIPT))
    spec = importlib.util.spec_from_loader("slate_mod", loader)
    mod = importlib.util.module_from_spec(spec)
    loader.exec_module(mod)
    return mod


SEED_CONFIG = """schema: 1
time_zone: Asia/Karachi
signal:
  day_start: "05:00"
  day_end: "23:30"
  quiet_hours: ["00:30", "05:00"]
  gate_unset_nag_every_min: 10
  ladder:
    - { until: "13:00", every_min: 90, level: 1 }
    - { until: "18:00", every_min: 45, level: 2 }
    - { until: "23:30", every_min: 20, level: 3 }
"""

TASKS = """---
type: list
title: Tasks
---
| id | title | area | due | priority | status | notes |
| --- | --- | --- | --- | --- | --- | --- |
| t001 | Call the printer | Business | 2026-12-12T17:00 | P1 | Todo |  |
| t002 | Renew domain | Business | 2026-12-10 | P2 | Todo |  |
| t003 | Old | Life | 2026-12-01 | P3 | Done |  |
"""


class SlateTest(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.gh = FakeGitHub()
        self.gh.commit(".slate/config.yml", SEED_CONFIG, "seed")
        self.gh.commit("tasks/tasks.md", TASKS, "seed")
        self.server = self.gh.serve()
        theme = self.tmp / "theme"
        theme.mkdir()
        (theme / "colors.toml").write_text('mode = "dark"\nbackground = "#1a1b26"\nforeground = "#a9b1d6"\nbright_foreground = "#c0caf5"\ndark_foreground = "#565f89"\nred = "#f7768e"\n')
        self.env = {
            "SLATE_API": f"http://127.0.0.1:{self.server.server_port}",
            "SLATE_CONFIG_DIR": str(self.tmp / "conf"),
            "SLATE_STATE_DIR": str(self.tmp / "state"),
            "SLATE_DATA_DIR": str(self.tmp / "data"),
            "SLATE_PLUGINS_DIR": str(self.tmp / "plugins"),
            "SLATE_OMARCHY_THEME_DIR": str(theme),
            "SLATE_NO_UPDATE": "1",
            "SLATE_NOW": "2026-12-12T10:00:00+05:00",
            "PATH": "/usr/bin:/bin",  # no omarchy-* or notify-send: side effects stay off
        }
        self.saved_env = dict(os.environ)
        self.m = load_module(self.env)
        cred = {"owner": "o", "repo": "notes", "branch": "main", "device": "omarchy", "token": "test-token"}
        (self.tmp / "conf").mkdir()
        (self.tmp / "conf" / "credentials.json").write_text(json.dumps(cred))

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        os.environ.clear()
        os.environ.update(self.saved_env)
        shutil.rmtree(self.tmp, ignore_errors=True)

    def run_cmd(self, *args) -> dict:
        buf = io.StringIO()
        with redirect_stdout(buf):
            self.m.main(list(args))
        out = buf.getvalue().strip().splitlines()
        return json.loads(out[-1]) if out else {}

    def test_gate_then_set_then_done(self):
        t = self.run_cmd("tick")
        self.assertTrue(t["ok"], t)
        self.assertTrue(t["gate"])
        self.assertEqual(t["bar"], "SIGNAL ?")
        self.assertTrue(t["nag"]["gate"])
        self.assertTrue(t["summon"])
        self.assertEqual([d["title"] for d in t["deadlines"]], ["Renew domain", "Call the printer"])
        self.assertTrue(t["deadlines"][0]["overdue"])

        self.assertTrue(self.run_cmd("set", "Send the proposal", "Lab report", "Deep work")["ok"])
        text = self.gh.files["signal/2026/2026-12-12.md"]
        self.assertIn("set_on: omarchy", text)
        self.assertIn("# SIGNAL — Sat 12 Dec 2026", text)
        self.assertEqual(self.gh.commits[-1], "slate: 1 edit in signal/2026/2026-12-12.md [omarchy]")

        t = self.run_cmd("tick")
        self.assertFalse(t["gate"])
        self.assertEqual(t["bar"], "SIGNAL □□□")
        self.assertIsNone(t["nag"])  # nagged 0 min ago

        self.run_cmd("done", "s2")
        t = self.run_cmd("tick")
        self.assertEqual(t["bar"], "SIGNAL □■□")
        self.assertIn("done_at:2026-12-12T10:00:00+05:00", self.gh.files["signal/2026/2026-12-12.md"])

    def test_tick_has_every_field_the_panel_reads(self):
        """Panel.qml is a thin view over `slate tick`: every field it reads must be in the output."""
        qml = (PLUGIN / "Panel.qml").read_text()
        wanted = set(re.findall(r"\binfo\.(\w+)", qml))
        t = self.run_cmd("tick")
        self.run_cmd("set", "One", "Two", "Three")
        t2 = self.run_cmd("tick")
        setup_keys = {"setup", "ok", "error", "bar"}
        for key in wanted:
            self.assertTrue(key in t or key in setup_keys, f"Panel.qml reads info.{key}, tick never sends it")
        item_fields = set(re.findall(r"\bmodelData\.(\w+)", qml))
        self.run_cmd("capture", "x")
        t3 = self.run_cmd("tick")
        local = {"key", "state", "time", "text", "sorted"}  # rows Panel.qml builds itself (SENT TODAY)
        row_keys = set(t2["items"][0]) | set(t["deadlines"][0]) | set(t["day"][0]) | set(t3["inbox"][0]) | local
        self.assertTrue(item_fields <= row_keys, item_fields - row_keys)

    def test_set_never_overwrites_a_signal_set_elsewhere(self):
        self.run_cmd("set", "From the iPad")
        before = self.gh.files["signal/2026/2026-12-12.md"]
        self.run_cmd("set", "From Omarchy")
        self.assertEqual(self.gh.files["signal/2026/2026-12-12.md"], before)

    def test_concurrent_edit_is_merged_by_retry(self):
        self.run_cmd("set", "one", "two", "three")

        def other_device(path):
            day = self.m.parse_signal(self.gh.files[path])
            day["items"][0]["done"] = True
            day["items"][0]["doneAt"] = "2026-12-12T09:59:00+05:00"
            self.gh.commit(path, self.m.serialize_signal(day), "slate: 1 edit [ipad]")

        self.gh.before_put = other_device
        self.assertTrue(self.run_cmd("done", "s3")["ok"])
        day = self.m.parse_signal(self.gh.files["signal/2026/2026-12-12.md"])
        self.assertEqual([i["done"] for i in day["items"]], [True, False, True])

    def test_unchanged_repo_costs_one_free_request(self):
        self.run_cmd("tick")
        self.gh.requests.clear()
        self.run_cmd("tick")
        self.assertEqual(self.gh.requests, ["GET /repos/o/notes/git/ref/heads/main"])

    def test_capture_reply_and_tick_show_what_landed(self):
        r = self.run_cmd("capture", "call", "Ahmed")
        self.assertEqual(r, {"ok": True, "time": "10:00", "text": "call Ahmed", "path": "inbox/2026-12-12.md"})
        t = self.run_cmd("tick")
        self.assertEqual(t["inbox"], [{"time": "10:00", "kind": "text", "device": "omarchy", "text": "call Ahmed", "sorted": False}])

    def test_done_replies_with_the_new_state_and_toggles_back(self):
        self.run_cmd("set", "One", "Two", "Three")
        r = self.run_cmd("done", "s1")
        self.assertEqual(r, {"ok": True, "id": "s1", "done": True, "doneAt": "10:00"})
        self.assertEqual(self.run_cmd("tick")["items"][0]["doneAt"], "10:00")
        self.assertEqual(self.run_cmd("done", "s1"), {"ok": True, "id": "s1", "done": False, "doneAt": ""})

    def test_my_day_lists_overdue_first_then_today(self):
        day = self.run_cmd("tick")["day"]
        self.assertEqual([(d["title"], d["overdue"], d["label"]) for d in day],
                         [("Renew domain", True, "Thu 10 Dec"), ("Call the printer", False, "17:00")])

    def test_capture_appends_a_line(self):
        self.run_cmd("capture", "call", "Ahmed", "about", "the", "invoice")
        self.run_cmd("capture", "second")
        self.assertEqual(
            self.gh.files["inbox/2026-12-12.md"],
            "- 10:00 [text] [omarchy] call Ahmed about the invoice\n- 10:00 [text] [omarchy] second\n",
        )

    def test_theme_sync_writes_once(self):
        t = self.run_cmd("tick")
        self.assertEqual(t["theme"], "theme")
        pal = json.loads(self.gh.files[".slate/theme.json"])
        self.assertEqual(pal, {"source": "omarchy", "name": "theme", "dark": True, "paper": "#1a1b26", "ink": "#c0caf5", "ink2": "#a9b1d6", "ink3": "#565f89", "signal": "#f7768e"})
        n = len(self.gh.commits)
        self.run_cmd("tick")
        self.assertEqual(len(self.gh.commits), n)

    def test_unreadable_theme_falls_back_to_paper_with_theme_red(self):
        theme = Path(self.env["SLATE_OMARCHY_THEME_DIR"])
        (theme / "colors.toml").write_text('background = "#777777"\nforeground = "#808080"\nred = "#ff0000"\n')
        self.run_cmd("theme-sync")
        pal = json.loads(self.gh.files[".slate/theme.json"])
        self.assertEqual(pal["paper"], "#ebe7de")
        self.assertEqual(pal["signal"], "#ff0000")

    def test_offline_tick_uses_cache(self):
        self.run_cmd("tick")
        self.server.shutdown()
        self.server.server_close()
        self.server.server_close()
        t = self.run_cmd("tick")
        self.assertTrue(t["offline"])
        self.assertEqual(len(t["deadlines"]), 2)

    def test_quiet_hours_and_level_three(self):
        os.environ["SLATE_NOW"] = "2026-12-13T01:00:00+05:00"  # quiet (belongs to the 12th)
        t = self.run_cmd("tick")
        self.assertTrue(t["quiet"])
        self.assertIsNone(t["nag"])
        self.assertEqual(t["date"], "2026-12-12")
        os.environ["SLATE_NOW"] = "2026-12-12T19:00:00+05:00"
        self.run_cmd("set", "one")
        state = json.loads((self.tmp / "state" / "state.json").read_text())
        state.pop("lastNagAt", None)
        (self.tmp / "state" / "state.json").write_text(json.dumps(state))
        t = self.run_cmd("tick")
        self.assertEqual(t["nag"]["level"], 3)
        self.assertTrue(t["summon"])
        self.assertTrue(t["late"])

    def test_no_credentials_asks_for_setup(self):
        (self.tmp / "conf" / "credentials.json").unlink()
        t = self.run_cmd("tick")
        self.assertTrue(t["setup"])

    def test_setup_stores_private_credentials(self):
        (self.tmp / "conf" / "credentials.json").unlink()
        stdin = io.StringIO("o\nnotes\nomarchy\ntest-token\n")
        old = sys.stdin
        sys.stdin = stdin
        try:
            with redirect_stdout(io.StringIO()):
                rc = self.m.main(["setup", "--token-stdin"])
        finally:
            sys.stdin = old
        self.assertEqual(rc, 0)
        f = self.tmp / "conf" / "credentials.json"
        self.assertEqual(stat.S_IMODE(f.stat().st_mode), 0o600)
        self.assertEqual(json.loads(f.read_text())["token"], "test-token")

    def test_state_file_is_private(self):
        self.run_cmd("tick")
        self.assertEqual(stat.S_IMODE((self.tmp / "state" / "state.json").stat().st_mode), 0o600)


class UpdateTest(unittest.TestCase):
    """install and self-update from a local git 'origin'."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.origin = self.tmp / "origin"
        work = self.tmp / "work"
        subprocess.run(["git", "init", "-q", "-b", "main", str(work)], check=True)
        self.work = work
        self.write_plugin("1.0.0")
        self.commit("v1")
        subprocess.run(["git", "clone", "-q", "--bare", str(work), str(self.origin)], check=True)
        self.saved_env = dict(os.environ)
        self.env = {
            "SLATE_DATA_DIR": str(self.tmp / "data"),
            "SLATE_PLUGINS_DIR": str(self.tmp / "plugins"),
            "SLATE_CONFIG_DIR": str(self.tmp / "conf"),
            "SLATE_STATE_DIR": str(self.tmp / "state"),
            "SLATE_SOURCE": "file://" + str(self.origin),
            "PATH": "/usr/bin:/bin",
        }
        self.m = load_module(self.env)

    def tearDown(self):
        os.environ.clear()
        os.environ.update(self.saved_env)
        shutil.rmtree(self.tmp, ignore_errors=True)

    def write_plugin(self, version):
        p = self.work / "omarchy" / "plugin"
        (p / "bin").mkdir(parents=True, exist_ok=True)
        (p / "manifest.json").write_text(json.dumps({"id": "dienamist.slate", "version": version}))
        (p / "bin" / "slate").write_text("#!/bin/sh\n")

    def commit(self, msg):
        g = ["git", "-C", str(self.work), "-c", "user.email=t@t", "-c", "user.name=t"]
        subprocess.run(g + ["add", "-A"], check=True)
        subprocess.run(g + ["commit", "-qm", msg], check=True)

    def push(self):
        subprocess.run(["git", "-C", str(self.work), "push", "-q", str(self.origin), "main"], check=True)

    def run_cmd(self, *args):
        buf = io.StringIO()
        with redirect_stdout(buf):
            rc = self.m.main(list(args))
        return rc, buf.getvalue()

    def manifest_version(self):
        return json.loads((self.tmp / "plugins" / "dienamist.slate" / "manifest.json").read_text())["version"]

    def test_update_installs_then_follows_new_commits_and_keeps_previous(self):
        rc, out = self.run_cmd("update")
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.manifest_version(), "1.0.0")
        rc, out = self.run_cmd("update")
        self.assertFalse(json.loads(out)["updated"])

        self.write_plugin("1.1.0")
        self.commit("v1.1")
        self.push()
        rc, out = self.run_cmd("update")
        self.assertTrue(json.loads(out)["updated"], out)
        self.assertEqual(self.manifest_version(), "1.1.0")
        prev = json.loads((self.tmp / "data" / "previous" / "manifest.json").read_text())
        self.assertEqual(prev["version"], "1.0.0")
        self.assertTrue((self.tmp / "plugins" / "dienamist.slate" / ".slate-version").is_file())


    def fake_shell(self):
        """An omarchy-shell on PATH that records what it was asked to do."""
        bindir = self.tmp / "fakebin"
        bindir.mkdir(exist_ok=True)
        log = self.tmp / "shell.log"
        sh = bindir / "omarchy-shell"
        sh.write_text(f'#!/bin/sh\necho "$@" >> {log}\n')
        sh.chmod(0o755)
        os.environ["PATH"] = f"{bindir}:/usr/bin:/bin"
        return log

    def test_new_views_reload_the_shell_but_a_helper_change_only_rescans(self):
        log = self.fake_shell()
        self.run_cmd("update")
        (self.work / "omarchy" / "plugin" / "bin" / "slate").write_text("#!/bin/sh\necho v2\n")
        self.commit("helper only")
        self.push()
        self.run_cmd("update")
        self.assertEqual(log.read_text().splitlines()[-1], "shell rescanPlugins")
        (self.work / "omarchy" / "plugin" / "Panel.qml").write_text("// new\n")
        self.commit("view")
        self.push()
        self.run_cmd("update")
        self.assertEqual(log.read_text().splitlines()[-1], "shell reloadPlugins")


    def test_install_waits_for_the_shell_to_find_the_plugin_before_enabling(self):
        """The shell scans in the background: enabling straight after rescanPlugins answers 'unknown'."""
        bindir = self.tmp / "fakebin"
        bindir.mkdir()
        n = self.tmp / "n"
        log = self.tmp / "shell.log"
        (bindir / "omarchy-shell").write_text(f"""#!/bin/sh
echo "$@" >> {log}
case "$2" in
  listPlugins)
    c=$(cat {n} 2>/dev/null || echo 0); c=$((c+1)); echo $c > {n}
    if [ $c -lt 3 ]; then echo '[]'; elif grep -q enablePlugin {log}; then echo '[{{"id":"dienamist.slate","enabled":true}}]'; else echo '[{{"id":"dienamist.slate","enabled":false}}]'; fi ;;
  enablePlugin) if [ $(cat {n}) -ge 3 ]; then echo ok; else echo unknown; fi ;;
esac
""")
        (bindir / "omarchy-shell").chmod(0o755)
        os.environ["PATH"] = f"{bindir}:/usr/bin:/bin"
        with redirect_stdout(io.StringIO()) as out:
            self.assertTrue(self.m.enable_in_shell(wait_s=5))
        self.assertIn("on the bar", out.getvalue())
        self.assertIn("shell enablePlugin dienamist.slate {}", log.read_text())
        with redirect_stdout(io.StringIO()) as out:
            self.assertTrue(self.m.enable_in_shell(wait_s=5))  # already enabled: nothing to do
        self.assertEqual(log.read_text().count("enablePlugin"), 1)

class PluginShapeTest(unittest.TestCase):
    """The rules omarchy-plugin-validate enforces, checked here because CI has no Omarchy."""

    def test_manifest_and_files(self):
        m = json.loads((PLUGIN / "manifest.json").read_text())
        self.assertEqual(m["schemaVersion"], 1)
        for field in ("id", "name", "version", "kinds", "entryPoints"):
            self.assertIn(field, m)
        self.assertRegex(m["id"], r"^[A-Za-z0-9][A-Za-z0-9._-]*$")
        self.assertFalse(m["id"].startswith("omarchy."))
        self.assertIn("barWidget", m["entryPoints"])
        self.assertIn(m["barWidget"]["defaultSection"], ["left", "centerBegin", "center", "centerEnd", "tray", "right"])
        for ep in m["entryPoints"].values():
            self.assertFalse(ep.startswith("/") or ".." in ep)
            self.assertTrue((PLUGIN / ep).is_file(), ep)
        for f in PLUGIN.rglob("*"):
            self.assertFalse(f.is_symlink(), f)
        self.assertTrue(os.access(PLUGIN / "bin" / "slate", os.X_OK))

if __name__ == "__main__":
    unittest.main()
