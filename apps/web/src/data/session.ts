import { GitHubClient, GitHubError, OfflineError, seal, SyncEngine, unseal, type SyncStatus } from '@slate/core';
import { create } from 'zustand';
import { DexieStore, kvDel, kvGet, kvSet, wipeLocalData, type Connection } from './db';
import { startScheduler } from './scheduler';
import { lockSecrets, unlockSecrets } from './secrets';

/**
 * App session: onboarding → locked → ready. Owns the one SyncEngine instance.
 * The GitHub token only exists in plaintext in memory while unlocked.
 */
export type Phase = 'loading' | 'onboarding' | 'locked' | 'ready';

export interface ConnectInput {
  owner: string;
  repo: string;
  branch?: string;
  token: string;
  passcode: string;
  device: string;
}

interface SessionState {
  phase: Phase;
  conn: Omit<Connection, 'token'> | null;
  engine: SyncEngine | null;
  status: SyncStatus | null;
  /** Bumped whenever file contents change locally or from a pull; components re-read on change. */
  revision: number;
  init(): Promise<void>;
  connect(input: ConnectInput): Promise<void>;
  unlock(passcode: string): Promise<void>;
  lock(): void;
  disconnect(): Promise<void>;
  setAutoLock(min: number): Promise<void>;
}

const CONN_KEY = 'connection';
let stopScheduler: (() => void) | null = null;
let unsubs: Array<() => void> = [];

export const useSession = create<SessionState>((set, get) => {
  async function start(conn: Connection, token: string) {
    const client = new GitHubClient({ owner: conn.owner, repo: conn.repo, branch: conn.branch }, token);
    const engine = new SyncEngine({ client, store: new DexieStore(), device: conn.device });
    unsubs.forEach((u) => u());
    unsubs = [
      engine.onStatus((status) => set({ status })),
      engine.onChange(() => set((s) => ({ revision: s.revision + 1 }))),
    ];
    const { token: _sealed, ...rest } = conn;
    set({ engine, conn: rest, phase: 'ready' });
    stopScheduler?.();
    stopScheduler = startScheduler(engine, {
      autoLockMin: conn.autoLockMin,
      onLock: () => get().lock(),
      onLocalWrite: () => set((s) => ({ revision: s.revision + 1 })),
    });
  }

  return {
    phase: 'loading',
    conn: null,
    engine: null,
    status: null,
    revision: 0,

    async init() {
      const conn = await kvGet<Connection>(CONN_KEY);
      if (!conn) return set({ phase: 'onboarding' });
      const { token: _sealed, ...rest } = conn;
      set({ phase: 'locked', conn: rest });
    },

    async connect(input) {
      const owner = input.owner.trim();
      const repo = input.repo.trim();
      const token = input.token.trim();
      const client = new GitHubClient({ owner, repo, branch: input.branch ?? 'main' }, token);
      let access;
      try {
        access = await client.checkAccess();
      } catch (err) {
        if (err instanceof OfflineError) throw new Error('No connection to GitHub. Check your network and try again.', { cause: err });
        if (err instanceof GitHubError && err.status === 401) throw new Error('GitHub rejected that token. Check it was copied fully.', { cause: err });
        if (err instanceof GitHubError && (err.status === 403 || err.status === 404))
          throw new Error(`The token cannot see ${owner}/${repo}. Give it access to that repository only, with Contents read & write.`, { cause: err });
        throw err;
      }
      if (!access.private) throw new Error(`${owner}/${repo} is public. Slate only stores data in a private repository.`);
      if (!access.canPush) throw new Error('The token can read but not write. Set Contents to "Read and write".');
      const conn: Connection = {
        owner,
        repo,
        branch: input.branch ?? access.defaultBranch,
        device: input.device.trim().toLowerCase().replace(/[^a-z0-9-]/g, '') || 'device',
        token: await seal(token, input.passcode),
        autoLockMin: 15,
      };
      await kvSet(CONN_KEY, conn);
      await unlockSecrets(input.passcode);
      await start(conn, token);
    },

    async unlock(passcode) {
      const conn = await kvGet<Connection>(CONN_KEY);
      if (!conn) return set({ phase: 'onboarding' });
      const token = await unseal(conn.token, passcode); // throws WrongPasscodeError
      await unlockSecrets(passcode);
      await start(conn, token);
    },

    lock() {
      lockSecrets();
      stopScheduler?.();
      stopScheduler = null;
      unsubs.forEach((u) => u());
      unsubs = [];
      set({ engine: null, phase: get().conn ? 'locked' : 'onboarding' });
    },

    async disconnect() {
      get().lock();
      await kvDel(CONN_KEY);
      await wipeLocalData();
      set({ conn: null, phase: 'onboarding', status: null });
    },

    async setAutoLock(min) {
      const conn = await kvGet<Connection>(CONN_KEY);
      if (!conn) return;
      await kvSet(CONN_KEY, { ...conn, autoLockMin: min });
      set({ conn: { ...get().conn!, autoLockMin: min } });
    },
  };
});

/** Write through the engine and schedule a push. The single mutation entry point for the UI. */
export async function writeFile(path: string, content: string | null): Promise<void> {
  const engine = useSession.getState().engine;
  if (!engine) throw new Error('Slate is locked.');
  await engine.write(path, content);
  window.dispatchEvent(new CustomEvent('slate:local-write'));
}

/** Atomic read-merge-write (editors). Returns the content actually stored. */
export async function updateFile(path: string, fn: (current: string | null) => string | null): Promise<string | null> {
  const engine = useSession.getState().engine;
  if (!engine) throw new Error('Slate is locked.');
  const out = await engine.update(path, fn);
  window.dispatchEvent(new CustomEvent('slate:local-write'));
  return out;
}
