import { describe, expect, it } from 'vitest';
import { SyncEngine } from './engine';
import { GitHubClient } from './github';
import { MemoryStore } from './store';

/**
 * Opt-in test against a REAL repository branch (never main). Create the branch first, e.g.
 *   git -C ~/lab/slate-notes push origin main:live-test
 * then:
 *   SLATE_LIVE_REPO=owner/slate-notes SLATE_LIVE_BRANCH=live-test SLATE_LIVE_TOKEN=$(cat token) pnpm vitest run packages/core/src/sync/live.test.ts
 * The token is read from the environment only and never printed. Delete the branch afterwards.
 */
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const repo = env.SLATE_LIVE_REPO;
const branch = env.SLATE_LIVE_BRANCH;

describe.skipIf(!repo || !branch || branch === 'main')('live GitHub sync', () => {
  const [owner, name] = (repo ?? '/').split('/') as [string, string];
  const dev = (device: string) =>
    new SyncEngine({ client: new GitHubClient({ owner, repo: name, branch: branch! }, env.SLATE_LIVE_TOKEN ?? ''), store: new MemoryStore(), device });

  it('two devices: offline edits, both reconnect, clean merge, 304 when idle', async () => {
    const ipad = dev('ipad');
    const imac = dev('imac');
    await ipad.pull();
    await imac.pull();
    const path = 'notes/live-test.md';
    await ipad.write(path, 'one\ntwo\nthree\n');
    expect((await ipad.push()).files).toEqual([path]);
    await imac.pull();

    await ipad.write(path, 'one from ipad\ntwo\nthree\n');
    await imac.write(path, 'one\ntwo\nthree from imac\n');
    await ipad.sync();
    const second = await imac.sync(); // non-fast-forward → pull, merge, retry
    expect(second.push.attempts).toBeGreaterThanOrEqual(2);
    await ipad.pull();
    expect(await ipad.read(path)).toBe('one from ipad\ntwo\nthree from imac\n');
    expect((await ipad.pull()).notModified).toBe(true);
    console.log(`rate limit remaining: ${ipad.rateLimit?.remaining} · requests: ${ipad.requestCount}`);
  }, 60_000);
});
