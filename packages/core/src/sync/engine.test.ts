import { describe, expect, it } from 'vitest';
import { parseList, serializeList, newList } from '../formats/list';
import { newSignalDay, parseSignal, serializeSignal } from '../formats/signal';
import { SyncEngine } from './engine';
import { GitHubClient } from './github';
import { MemoryStore } from './store';
import { FakeGitHub } from './testing/fake-github';

const noSleep = () => Promise.resolve();

function device(gh: FakeGitHub, name: string) {
  const client = new GitHubClient({ owner: gh.owner, repo: gh.repo, branch: gh.branch }, 'test-token', gh.fetch);
  const store = new MemoryStore();
  const engine = new SyncEngine({ client, store, device: name, sleep: noSleep });
  return { client, store, engine };
}

function seeded(files: Record<string, string> = {}) {
  const gh = new FakeGitHub();
  gh.commitFiles({ 'notes/a.md': 'line 1\nline 2\nline 3\n', '.slate/config.yml': 'schema: 1\ntime_zone: Asia/Karachi\n', ...files }, 'seed');
  return gh;
}

describe('pull', () => {
  it('downloads everything once, then answers from a 304', async () => {
    const gh = seeded();
    const { engine } = device(gh, 'ipad');
    const first = await engine.pull();
    expect(first.changed.sort()).toEqual(['.slate/config.yml', 'notes/a.md']);
    expect(await engine.read('notes/a.md')).toBe('line 1\nline 2\nline 3\n');

    gh.requests = [];
    const second = await engine.pull();
    expect(second.notModified).toBe(true);
    expect(gh.requests).toEqual(['GET /git/ref/heads/main']);
  });

  it('picks up a hand edit made on github.com and downloads only that blob', async () => {
    const gh = seeded({ 'notes/b.md': 'b\n' });
    const { engine } = device(gh, 'ipad');
    await engine.pull();
    gh.commitFiles({ 'notes/b.md': 'b edited on the web\n' });
    gh.requests = [];
    const res = await engine.pull();
    expect(res.changed).toEqual(['notes/b.md']);
    expect(gh.requests.filter((r) => r.startsWith('GET /git/blobs/'))).toHaveLength(1);
    expect(await engine.read('notes/b.md')).toBe('b edited on the web\n');
  });

  it('drops files deleted on GitHub', async () => {
    const gh = seeded({ 'notes/gone.md': 'x\n' });
    const { engine } = device(gh, 'ipad');
    await engine.pull();
    gh.commitFiles({ 'notes/gone.md': null });
    await engine.pull();
    expect(await engine.read('notes/gone.md')).toBeNull();
  });
});

describe('push', () => {
  it('batches offline edits into exactly one commit when back online', async () => {
    const gh = seeded();
    const { engine } = device(gh, 'ipad');
    await engine.pull();
    const before = gh.commitCount();

    gh.offline = true;
    await engine.write('notes/a.md', 'line 1 edited\nline 2\nline 3\n');
    await engine.write('notes/new.md', '# New\n');
    await engine.write('notes/a.md', 'line 1 edited twice\nline 2\nline 3\n');
    await expect(engine.push()).rejects.toThrow('offline');
    expect(engine.getStatus()).toMatchObject({ state: 'offline', pending: 2 });

    gh.offline = false;
    const res = await engine.push();
    expect(res.files.sort()).toEqual(['notes/a.md', 'notes/new.md']);
    expect(gh.commitCount()).toBe(before + 1);
    expect(gh.headMessage()).toBe('slate: 2 files changed [ipad]');
    expect(gh.files()['notes/a.md']).toBe('line 1 edited twice\nline 2\nline 3\n');
    expect(engine.getStatus().pending).toBe(0);
  });

  it('names the file and edit count for a single-file commit', async () => {
    const gh = seeded();
    const { engine } = device(gh, 'imac');
    await engine.pull();
    for (const n of [1, 2, 3]) await engine.write('notes/a.md', `v${n}\n`);
    await engine.push();
    expect(gh.headMessage()).toBe('slate: 3 edits in notes/a.md [imac]');
  });

  it('pushes deletions', async () => {
    const gh = seeded();
    const { engine } = device(gh, 'imac');
    await engine.pull();
    await engine.write('notes/a.md', null);
    await engine.push();
    expect(gh.files()['notes/a.md']).toBeUndefined();
  });

  it('keeps an edit made while a push is in flight', async () => {
    const gh = seeded();
    const { engine } = device(gh, 'ipad');
    await engine.pull();
    await engine.write('notes/a.md', 'first\n');
    let late: Promise<void> | null = null;
    gh.beforeRequest = (method, path) => {
      if (method === 'POST' && path === '/git/commits' && !late) late = engine.write('notes/a.md', 'second\n');
    };
    await engine.push();
    await late;
    expect(gh.files()['notes/a.md']).toBe('first\n');
    expect(await engine.read('notes/a.md')).toBe('second\n');
    expect(engine.getStatus().pending).toBe(1);
    gh.beforeRequest = null;
    await engine.push();
    expect(gh.files()['notes/a.md']).toBe('second\n');
  });

  it('update() merges an editor buffer with changes that arrived after it was read', async () => {
    const gh = seeded();
    const { engine } = device(gh, 'ipad');
    await engine.pull();
    const editorBase = (await engine.read('notes/a.md'))!;
    gh.commitFiles({ 'notes/a.md': 'line 1\nline 2\nline 3 from web\n' });
    await engine.pull(); // remote change lands while the editor is still typing
    const editorText = 'line 1 typed\nline 2\nline 3\n';
    const { mergeText } = await import('./text-merge');
    const out = await engine.update('notes/a.md', (cur) => (cur === editorBase ? editorText : mergeText(editorBase, editorText, cur ?? '').text));
    expect(out).toBe('line 1 typed\nline 2\nline 3 from web\n');
  });

  it('round-trips bytes exactly: BOM, CRLF, Urdu, emoji, no trailing newline', async () => {
    const gh = seeded();
    const a = device(gh, 'ipad');
    const b = device(gh, 'imac');
    const tricky = '﻿---\r\ntitle: سلام\r\n---\r\nکلائنٹ کو فون 📞\r\n|a\\|b|\r\nend';
    await a.engine.pull();
    await a.engine.write('notes/tricky.md', tricky);
    await a.engine.push();
    expect(gh.files()['notes/tricky.md']).toBe(tricky);
    await b.engine.pull();
    expect(await b.engine.read('notes/tricky.md')).toBe(tricky);
  });
});

describe('two devices, offline, both reconnect orders', () => {
  for (const order of [['ipad', 'imac'], ['imac', 'ipad']] as const) {
    describe(`${order[0]} pushes first`, () => {
      async function setup(extra: Record<string, string> = {}) {
        const gh = seeded(extra);
        const devs = { ipad: device(gh, 'ipad'), imac: device(gh, 'imac') };
        await devs.ipad.engine.pull();
        await devs.imac.engine.pull();
        return { gh, devs };
      }
      async function reconnect(devs: Record<'ipad' | 'imac', ReturnType<typeof device>>) {
        await devs[order[0]].engine.sync();
        await devs[order[1]].engine.sync();
        await devs[order[0]].engine.pull();
      }

      it('notes: edits on different lines merge cleanly', async () => {
        const { gh, devs } = await setup();
        await devs.ipad.engine.write('notes/a.md', 'line 1 from ipad\nline 2\nline 3\n');
        await devs.imac.engine.write('notes/a.md', 'line 1\nline 2\nline 3 from imac\n');
        await reconnect(devs);
        const want = 'line 1 from ipad\nline 2\nline 3 from imac\n';
        expect(gh.files()['notes/a.md']).toBe(want);
        expect(await devs.ipad.engine.read('notes/a.md')).toBe(want);
        expect(await devs.imac.engine.read('notes/a.md')).toBe(want);
      });

      it('notes: same-line clash keeps both versions in conflict markers', async () => {
        const { gh, devs } = await setup();
        await devs.ipad.engine.write('notes/a.md', 'line 1\nline 2 IPAD\nline 3\n');
        await devs.imac.engine.write('notes/a.md', 'line 1\nline 2 IMAC\nline 3\n');
        await reconnect(devs);
        const text = gh.files()['notes/a.md']!;
        expect(text).toContain('line 2 IPAD');
        expect(text).toContain('line 2 IMAC');
        expect(text).toMatch(/^<{7} mine$/m);
        expect(devs[order[0]].engine.getStatus().conflicts).toEqual(['notes/a.md']);
      });

      it('inbox: captures appended on both devices are all kept, no conflict', async () => {
        const day = 'inbox/2026-12-11.md';
        const { gh, devs } = await setup({ [day]: '- 08:00 [text] first\n' });
        await devs.ipad.engine.write(day, '- 08:00 [text] first\n- 09:14 [ipad] call printer\n');
        await devs.imac.engine.write(day, '- 08:00 [text] first\n- 09:20 [imac] lab report\n');
        await reconnect(devs);
        const text = gh.files()[day]!;
        expect(text).toContain('call printer');
        expect(text).toContain('lab report');
        expect(text).not.toContain('<<<<<<<');
      });

      it('both devices create the same new file: nothing is lost', async () => {
        const { gh, devs } = await setup();
        await devs.ipad.engine.write('notes/new.md', 'from ipad\n');
        await devs.imac.engine.write('notes/new.md', 'from imac\n');
        await reconnect(devs);
        const text = gh.files()['notes/new.md']!;
        expect(text).toContain('from ipad');
        expect(text).toContain('from imac');
      });

      it('edit beats delete', async () => {
        const { gh, devs } = await setup();
        await devs.ipad.engine.write('notes/a.md', null);
        await devs.imac.engine.write('notes/a.md', 'line 1\nline 2 kept\nline 3\n');
        await reconnect(devs);
        expect(gh.files()['notes/a.md']).toBe('line 1\nline 2 kept\nline 3\n');
      });

      it('lists: rows added on both devices and different cells edited all survive', async () => {
        const path = 'business/clients.md';
        const list = serializeList({
          ...newList({ title: 'Clients', columns: [{ key: 'name', label: 'Name', type: 'text' }, { key: 'stage', label: 'Stage', type: 'select', options: ['Lead', 'Active'] }], views: [] }),
          rows: [{ id: 'k3f9', name: 'Acme', stage: 'Lead' }],
        });
        const { gh, devs } = await setup({ [path]: list });
        const edit = async (dev: ReturnType<typeof device>, fn: (d: ReturnType<typeof parseList>) => void) => {
          const d = parseList((await dev.engine.read(path))!);
          fn(d);
          await dev.engine.write(path, serializeList(d));
        };
        await edit(devs.ipad, (d) => {
          d.rows[0]!.stage = 'Active';
          d.rows.push({ id: 'ipd1', name: 'From iPad', stage: 'Lead' });
        });
        await edit(devs.imac, (d) => {
          d.rows[0]!.name = 'Acme Ltd';
          d.rows.push({ id: 'imc1', name: 'From iMac', stage: 'Lead' });
        });
        await reconnect(devs);
        const rows = parseList(gh.files()[path]!).rows;
        expect(rows.find((r) => r.id === 'k3f9')).toMatchObject({ name: 'Acme Ltd', stage: 'Active' });
        expect(rows.map((r) => r.id).sort()).toEqual(['imc1', 'ipd1', 'k3f9']);
        expect(await devs.ipad.engine.read(path)).toBe(gh.files()[path]);
      });

      it('signal: items marked done on different devices are all done', async () => {
        const path = 'signal/2026/2026-12-11.md';
        const day = serializeSignal(newSignalDay('2026-12-11', ['one', 'two', 'three'], '2026-12-11T06:00:00+05:00', 'ipad'));
        const { gh, devs } = await setup({ [path]: day });
        const mark = async (dev: ReturnType<typeof device>, i: number) => {
          const d = parseSignal((await dev.engine.read(path))!);
          Object.assign(d.items[i]!, { done: true, doneAt: '2026-12-11T10:00:00+05:00' });
          await dev.engine.write(path, serializeSignal(d));
        };
        await mark(devs.ipad, 0);
        await mark(devs.imac, 2);
        await reconnect(devs);
        expect(parseSignal(gh.files()[path]!).items.map((i) => i.done)).toEqual([true, false, true]);
      });

      it('config: a same-spot clash resolves to the remote value', async () => {
        const { gh, devs } = await setup();
        await devs.ipad.engine.write('.slate/config.yml', 'schema: 1\ntime_zone: Asia/Dubai\n');
        await devs.imac.engine.write('.slate/config.yml', 'schema: 1\ntime_zone: Europe/London\n');
        await reconnect(devs);
        const text = gh.files()['.slate/config.yml']!;
        expect(text).not.toContain('<<<<<<<');
        expect(text).toBe(`schema: 1\ntime_zone: ${order[0] === 'ipad' ? 'Asia/Dubai' : 'Europe/London'}\n`);
      });
    });
  }

  it('lists: a same-cell clash keeps remote, shows a chip, and "keep mine" restores the losing value', async () => {
    const path = 'business/clients.md';
    const list = serializeList({
      ...newList({ title: 'Clients', columns: [{ key: 'name', label: 'Name', type: 'text' }], views: [] }),
      rows: [{ id: 'k3f9', name: 'Acme' }],
    });
    const gh = seeded({ [path]: list });
    const ipad = device(gh, 'ipad');
    const imac = device(gh, 'imac');
    await ipad.engine.pull();
    await imac.engine.pull();
    const setName = async (dev: ReturnType<typeof device>, name: string) => {
      const d = parseList((await dev.engine.read(path))!);
      d.rows[0]!.name = name;
      await dev.engine.write(path, serializeList(d));
    };
    await setName(imac, 'Acme Remote');
    await imac.engine.sync();
    await setName(ipad, 'Acme Mine');
    await ipad.engine.sync();

    expect(parseList(gh.files()[path]!).rows[0]!.name).toBe('Acme Remote');
    expect(await ipad.engine.cellConflicts(path)).toEqual([{ row: 'k3f9', key: 'name', mine: 'Acme Mine' }]);
    expect(ipad.engine.getStatus().conflicts).toEqual([path]);

    await ipad.engine.resolveCellConflict(path, 'k3f9', 'name', 'mine');
    expect(await ipad.engine.cellConflicts(path)).toEqual([]);
    expect(ipad.engine.getStatus().conflicts).toEqual([]);
    await ipad.engine.sync();
    expect(parseList(gh.files()[path]!).rows[0]!.name).toBe('Acme Mine');
  });

  it('gives up after max retries instead of looping forever', async () => {
    const gh = seeded();
    const { client, store } = device(gh, 'ipad');
    const engine = new SyncEngine({ client, store, device: 'ipad', sleep: noSleep, maxRetries: 2 });
    await engine.pull();
    await engine.write('notes/a.md', 'mine\n');
    let n = 0;
    gh.beforeRequest = (method, path) => {
      if (method === 'PATCH' && path.startsWith('/git/refs')) gh.commitFiles({ [`notes/other-${n++}.md`]: 'x\n' });
    };
    await expect(engine.push()).rejects.toThrow('several retries');
  });
});
