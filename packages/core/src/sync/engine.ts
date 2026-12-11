import { GitHubError, OfflineError, type GitHubClient, type TreeChange } from './github';
import { mergeFile } from './merge';
import { isPending, type FileRecord, type SyncStore } from './store';
import { parseList, serializeList } from '../formats/list';
import { hasConflictMarkers } from './text-merge';

function hasConflict(r: FileRecord): boolean {
  return r.local !== null && (hasConflictMarkers(r.local) || (r.cellConflicts?.length ?? 0) > 0);
}

/** Only plain-text data files are synced; anything else in the repo is ignored. */
export const SYNCED_FILE = /\.(md|markdown|ya?ml|json|txt|csv)$/i;

export type SyncState = 'idle' | 'syncing' | 'offline' | 'error' | 'auth';

export interface SyncStatus {
  state: SyncState;
  pending: number;
  conflicts: string[];
  lastPullAt: number | null;
  lastPushAt: number | null;
  error: string | null;
  rateRemaining: number | null;
}

export interface PullResult {
  changed: string[];
  conflicts: string[];
  notModified: boolean;
}

export interface PushResult {
  commit: string | null;
  files: string[];
  attempts: number;
}

export interface SyncEngineOptions {
  client: GitHubClient;
  store: SyncStore;
  device: string;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  maxRetries?: number;
  blobConcurrency?: number;
}

type Listener = (status: SyncStatus) => void;

/**
 * GitHub-backed sync (SPEC §4.3). One owner; Claude Code maintains this file personally.
 * - pull: conditional ref read → tree diff by blob SHA → download only changed blobs → 3-way merge dirty files.
 * - push: every pending file goes into ONE commit via the Git Data API; non-fast-forward → pull, merge, retry.
 * All operations are serialized so a pull can never interleave with a push.
 */
export class SyncEngine {
  private readonly client: GitHubClient;
  private readonly store: SyncStore;
  private readonly device: string;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  private readonly maxRetries: number;
  private readonly blobConcurrency: number;
  private chain: Promise<unknown> = Promise.resolve();
  private listeners = new Set<Listener>();
  private changeListeners = new Set<(paths: string[]) => void>();
  private status: SyncStatus = { state: 'idle', pending: 0, conflicts: [], lastPullAt: null, lastPushAt: null, error: null, rateRemaining: null };

  constructor(opts: SyncEngineOptions) {
    this.client = opts.client;
    this.store = opts.store;
    this.device = opts.device;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.now = opts.now ?? Date.now;
    this.maxRetries = opts.maxRetries ?? 5;
    this.blobConcurrency = opts.blobConcurrency ?? 6;
  }

  // ── local API (what the UI uses) ─────────────────────────────────────────

  async read(path: string): Promise<string | null> {
    return (await this.store.get(path))?.local ?? null;
  }

  async list(prefix = ''): Promise<string[]> {
    return (await this.store.all())
      .filter((r) => r.local !== null && r.path.startsWith(prefix))
      .map((r) => r.path)
      .sort();
  }

  /** Write (or delete with null) a file locally. It is queued for the next push. */
  async write(path: string, content: string | null): Promise<void> {
    validatePath(path);
    await this.serial(async () => {
      const rec = (await this.store.get(path)) ?? { path, base: null, baseSha: null, local: null, edits: 0 };
      if (rec.local === content) return;
      rec.local = content;
      rec.edits += 1;
      if (rec.base === null && rec.local === null) await this.store.remove(path);
      else await this.store.put(rec);
      await this.refreshStatus();
    });
    this.emitChange([path]);
  }

  /**
   * Atomic read-modify-write, serialized with pulls and pushes. Use it when the new content was
   * derived from an older read (e.g. an editor buffer), so nothing that arrived meanwhile is lost.
   */
  async update(path: string, fn: (current: string | null) => string | null): Promise<string | null> {
    validatePath(path);
    let next: string | null = null;
    let changed = false;
    await this.serial(async () => {
      const rec = (await this.store.get(path)) ?? { path, base: null, baseSha: null, local: null, edits: 0 };
      next = fn(rec.local);
      if (rec.local === next) return;
      changed = true;
      rec.local = next;
      rec.edits += 1;
      if (rec.base === null && rec.local === null) await this.store.remove(path);
      else await this.store.put(rec);
      await this.refreshStatus();
    });
    if (changed) this.emitChange([path]);
    return next;
  }

  /** List cells where a concurrent remote edit won; `mine` is the value that lost (SPEC §4.4). */
  async cellConflicts(path: string): Promise<Array<{ row: string; key: string; mine: string }>> {
    return (await this.store.get(path))?.cellConflicts ?? [];
  }

  /**
   * Settle a list cell conflict. "theirs" just clears the chip; "mine" writes the losing value
   * back into the cell (a normal local edit that syncs like any other).
   */
  async resolveCellConflict(path: string, row: string, key: string, keep: 'mine' | 'theirs'): Promise<void> {
    validatePath(path);
    let changed = false;
    await this.serial(async () => {
      const rec = await this.store.get(path);
      const list = rec?.cellConflicts ?? [];
      const hit = list.find((c) => c.row === row && c.key === key);
      if (!rec || !hit) return;
      const rest = list.filter((c) => c !== hit);
      const next: FileRecord = { ...rec };
      if (rest.length) next.cellConflicts = rest;
      else delete next.cellConflicts;
      if (keep === 'mine' && rec.local !== null) {
        const doc = parseList(rec.local);
        const target = doc.rows.find((r) => r.id === row);
        if (target && key in target && target[key] !== hit.mine) {
          target[key] = hit.mine;
          next.local = serializeList(doc);
          next.edits += 1;
        }
      }
      await this.store.put(next);
      changed = true;
      await this.refreshStatus();
    });
    if (changed) this.emitChange([path]);
  }

  onStatus(fn: Listener): () => void {
    this.listeners.add(fn);
    fn(this.status);
    return () => this.listeners.delete(fn);
  }

  /** Fires with the paths whose local content changed because of a pull or merge. */
  onChange(fn: (paths: string[]) => void): () => void {
    this.changeListeners.add(fn);
    return () => this.changeListeners.delete(fn);
  }

  getStatus(): SyncStatus {
    return this.status;
  }

  /** Commits that touched a file, newest first (History view, SPEC §4.5). */
  history(path: string) {
    return this.client.listCommits(path);
  }

  /** File content at a commit; restore by passing it to write(). */
  readAt(path: string, commitSha: string) {
    return this.client.getFileAt(path, commitSha);
  }

  get rateLimit() {
    return this.client.rateLimit;
  }

  get requestCount() {
    return this.client.requestCount;
  }

  // ── network ──────────────────────────────────────────────────────────────

  pull(): Promise<PullResult> {
    return this.serial(() => this.guard(() => this.pullInner()));
  }

  push(): Promise<PushResult> {
    return this.serial(() => this.guard(() => this.pushInner()));
  }

  /** Pull then push, as one serialized operation. */
  sync(): Promise<{ pull: PullResult; push: PushResult }> {
    return this.serial(() =>
      this.guard(async () => {
        const pull = await this.pullInner();
        const push = await this.pushInner();
        return { pull, push };
      }),
    );
  }

  private async pullInner(): Promise<PullResult> {
    const meta = await this.store.getMeta();
    const head = await this.client.getHead(meta.etag);
    if (head === 'not-modified' || (head !== 'empty' && head.sha === meta.headSha)) {
      meta.lastPullAt = this.now();
      if (head !== 'not-modified') meta.etag = head.etag;
      await this.store.setMeta(meta);
      return { changed: [], conflicts: [], notModified: true };
    }
    if (head === 'empty') throw new GitHubError(409, 'The notes repository has no commits yet. Seed it first.');

    const treeSha = await this.client.getCommitTree(head.sha);
    const remote = new Map<string, string>();
    for (const e of await this.client.getTree(treeSha)) if (e.type === 'blob' && SYNCED_FILE.test(e.path)) remote.set(e.path, e.sha);

    const local = new Map((await this.store.all()).map((r) => [r.path, r]));
    const toFetch = [...remote].filter(([path, sha]) => local.get(path)?.baseSha !== sha);
    const contents = await this.fetchBlobs(toFetch.map(([, sha]) => sha));

    const changed: string[] = [];
    for (const [path, sha] of toFetch) {
      const theirs = contents.get(sha);
      if (theirs === undefined) continue;
      const rec = local.get(path) ?? { path, base: null, baseSha: null, local: null, edits: 0 };
      const next = this.mergeRecord(rec, theirs, sha);
      if (next.local !== rec.local) changed.push(path);
      await this.store.put(next);
    }
    // Deleted on GitHub.
    for (const rec of local.values()) {
      if (rec.baseSha === null || remote.has(rec.path)) continue;
      if (!isPending(rec)) {
        await this.store.remove(rec.path);
        changed.push(rec.path);
      } else {
        // Edited here, deleted there: the edit wins and is re-created on push.
        await this.store.put({ ...rec, base: null, baseSha: null });
      }
    }

    await this.store.setMeta({ ...meta, headSha: head.sha, treeSha, etag: head.etag, lastPullAt: this.now() });
    const conflicts = await this.conflictPaths();
    this.emitChange(changed);
    return { changed, conflicts, notModified: false };
  }

  private mergeRecord(rec: FileRecord, theirs: string, sha: string): FileRecord {
    if (!isPending(rec)) return { ...rec, base: theirs, baseSha: sha, local: theirs };
    const merged = mergeFile(rec.path, rec.base, rec.local, theirs);
    // One chip per cell: a newer losing value replaces an older one for the same cell.
    const byCell = new Map<string, { row: string; key: string; mine: string }>();
    for (const c of [...(rec.cellConflicts ?? []), ...(merged.cellConflicts ?? [])]) byCell.set(`${c.row}\u0000${c.key}`, c);
    const cellConflicts = [...byCell.values()];
    return { ...rec, base: theirs, baseSha: sha, local: merged.text, ...(cellConflicts.length ? { cellConflicts } : {}) };
  }

  private async pushInner(): Promise<PushResult> {
    let attempts = 0;
    for (;;) {
      attempts++;
      const pending = (await this.store.all()).filter(isPending);
      if (pending.length === 0) return { commit: null, files: [], attempts };

      const meta = await this.store.getMeta();
      if (!meta.headSha) {
        await this.pullInner();
        continue;
      }
      // Snapshot what we are pushing; edits made during the push stay pending.
      const snapshot = pending.map((r) => ({ path: r.path, content: r.local, edits: r.edits, hadBase: r.baseSha !== null }));
      const changes: TreeChange[] = [];
      const shas = new Map<string, string>();
      for (const s of snapshot) {
        if (s.content === null) {
          if (s.hadBase) changes.push({ path: s.path, sha: null });
          continue;
        }
        const sha = await this.client.createBlob(s.content);
        shas.set(s.path, sha);
        changes.push({ path: s.path, sha });
      }
      if (changes.length === 0) {
        for (const s of snapshot) await this.store.remove(s.path);
        return { commit: null, files: [], attempts };
      }
      const tree = await this.client.createTree(meta.treeSha, changes);
      const commit = await this.client.createCommit(commitMessage(snapshot, this.device), tree, [meta.headSha]);
      if (await this.client.updateHead(commit)) {
        for (const s of snapshot) {
          const rec = await this.store.get(s.path);
          if (!rec) continue;
          const stillSame = rec.local === s.content;
          if (s.content === null && stillSame) {
            await this.store.remove(s.path);
            continue;
          }
          await this.store.put({
            ...rec,
            base: s.content,
            baseSha: s.content === null ? null : (shas.get(s.path) ?? null),
            edits: stillSame ? 0 : Math.max(0, rec.edits - s.edits),
          });
        }
        await this.store.setMeta({ ...meta, headSha: commit, treeSha: tree, etag: null, lastPushAt: this.now() });
        return { commit, files: changes.map((c) => c.path), attempts };
      }
      // Non-fast-forward: another device pushed first.
      if (attempts > this.maxRetries) throw new GitHubError(409, 'Could not push after several retries; another device keeps pushing.');
      await this.sleep(Math.min(8000, 250 * 2 ** (attempts - 1)));
      await this.store.setMeta({ ...meta, etag: null });
      await this.pullInner();
    }
  }

  private async fetchBlobs(shas: string[]): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    const unique = [...new Set(shas)];
    let i = 0;
    const worker = async () => {
      while (i < unique.length) {
        const sha = unique[i++];
        if (sha) out.set(sha, await this.client.getBlob(sha));
      }
    };
    await Promise.all(Array.from({ length: Math.min(this.blobConcurrency, unique.length) }, worker));
    return out;
  }

  // ── plumbing ─────────────────────────────────────────────────────────────

  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.chain.then(fn, fn);
    this.chain = run.catch(() => undefined);
    return run;
  }

  private async guard<T>(fn: () => Promise<T>): Promise<T> {
    this.setStatus({ state: 'syncing', error: null });
    try {
      const result = await fn();
      this.setStatus({ state: 'idle' });
      return result;
    } catch (err) {
      if (err instanceof OfflineError) this.setStatus({ state: 'offline', error: null });
      else if (err instanceof GitHubError && (err.status === 401 || err.status === 403)) this.setStatus({ state: 'auth', error: err.message });
      else this.setStatus({ state: 'error', error: err instanceof Error ? err.message : String(err) });
      throw err;
    } finally {
      await this.refreshStatus();
    }
  }

  private async conflictPaths(): Promise<string[]> {
    return (await this.store.all()).filter(hasConflict).map((r) => r.path);
  }

  private async refreshStatus(): Promise<void> {
    const all = await this.store.all();
    const meta = await this.store.getMeta();
    this.setStatus({
      pending: all.filter(isPending).length,
      conflicts: all.filter(hasConflict).map((r) => r.path),
      lastPullAt: meta.lastPullAt,
      lastPushAt: meta.lastPushAt,
      rateRemaining: this.client.rateLimit?.remaining ?? null,
    });
  }

  private setStatus(patch: Partial<SyncStatus>): void {
    this.status = { ...this.status, ...patch };
    for (const l of this.listeners) l(this.status);
  }

  private emitChange(paths: string[]): void {
    if (paths.length === 0) return;
    for (const l of this.changeListeners) l(paths);
  }
}

export function commitMessage(files: Array<{ path: string; edits: number; content: string | null }>, device: string): string {
  let summary: string;
  if (files.length === 1 && files[0]) {
    const f = files[0];
    summary = f.content === null ? `delete ${f.path}` : `${f.edits} edit${f.edits === 1 ? '' : 's'} in ${f.path}`;
  } else {
    summary = `${files.length} files changed`;
  }
  return `slate: ${summary} [${device}]`;
}

function validatePath(path: string): void {
  if (!path || path.startsWith('/') || path.includes('..') || path.includes('\\') || !SYNCED_FILE.test(path)) {
    throw new Error(`invalid data path: ${path}`);
  }
}
