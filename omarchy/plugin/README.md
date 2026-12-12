# Slate for Omarchy

Shows today's SIGNAL in the bar (`SIGNAL ■□□ ●`), and opens a panel where you can:

- tick items off
- set the day's three, or skip the day
- capture a line to the inbox
- see the next deadlines

It reads and writes the same private notes repo as the Slate app, and it keeps Slate's colours in step with your Omarchy theme.

## Install (once)

```bash
curl -fsSL https://raw.githubusercontent.com/Dienamist/Slate/main/omarchy/plugin/bin/slate -o /tmp/slate-install && python3 /tmp/slate-install install
```

The install does four things:

1. Fetches the plugin into `~/.local/share/slate/src`, using a sparse clone of this repo that contains only `omarchy/`.
2. Puts the plugin in `~/.config/omarchy/plugins/dienamist.slate`.
3. Enables it in the bar and adds the `slate` command to `~/.local/bin`.
4. Asks for your notes repo and a fine-grained GitHub token, which needs only **Contents: read and write** on that one repo.

The token is stored in `~/.config/slate/credentials.json` with mode 600. It is never stored in a repo.

## Updates

There is nothing to do. Every 6 hours the bar's tick checks this repo's `main` branch in the background and installs anything new:

- It checks with Omarchy's validator first.
- It keeps the old copy in `~/.local/share/slate/previous`.
- It reloads the shell only when the panel itself changed.

To update right away, run:

```bash
slate update
```

## The bar

| Shows | Means |
|---|---|
| `SIGNAL ?` (red) | SIGNAL isn't set for today yet. Click to set it. |
| `SIGNAL □■□` | Done and open items. Red after 13:00 while any are open. |
| `SIGNAL —` | Today was skipped. |
| `●` / `○` / `×` | Synced / waiting (offline, or a save in flight) / last sync failed |

- Left click: opens the panel.
- Middle click: refreshes.
- Right click: opens the Slate web app.

When the nag ladder reaches level 3, or the gate is still open, the panel opens by itself.

To open the panel from a key binding, use:

```bash
omarchy-shell shell summon dienamist.slate '{}'
```

## Command line

```text
slate tick              what the bar shows, as JSON (also nags, syncs the theme, checks for updates)
slate set A [B] [C]     set today's SIGNAL (never overwrites one set on another device)
slate done s2           mark an item done
slate skip "reason"     skip today, with the reason recorded
slate capture "text"    add a line to inbox/YYYY-MM-DD.md
slate open              open the Slate web app
slate doctor            check everything the bar needs, with the fix for anything missing
slate enable            put the widget on the bar
slate setup             connect (or reconnect) the notes repo
slate update [--force]  update now
```
