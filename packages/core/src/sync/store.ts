/** Persistence for the sync engine. Dexie-backed in the browser, in-memory in tests and the plugin. */
export interface FileRecord {
  path: string;
  /** Content at the last sync (the 3-way merge base). null = not on GitHub. */
  base: string | null;
  baseSha: string | null;
  /** Current local content. null = deleted locally. */
  local: string | null;
  /** Number of local edits since the last push (for the commit message). */
  edits: number;
  /** List cells where the remote value won a clash; the UI shows a chip with my value. */
  cellConflicts?: Array<{ row: string; key: string; mine: string }>;
}

export interface SyncMeta {
  headSha: string | null;
  treeSha: string | null;
  etag: string | null;
  lastPullAt: number | null;
  lastPushAt: number | null;
}

export const EMPTY_META: SyncMeta = { headSha: null, treeSha: null, etag: null, lastPullAt: null, lastPushAt: null };

export interface SyncStore {
  getMeta(): Promise<SyncMeta>;
  setMeta(meta: SyncMeta): Promise<void>;
  get(path: string): Promise<FileRecord | undefined>;
  put(rec: FileRecord): Promise<void>;
  remove(path: string): Promise<void>;
  all(): Promise<FileRecord[]>;
}

export class MemoryStore implements SyncStore {
  private meta: SyncMeta = { ...EMPTY_META };
  private files = new Map<string, FileRecord>();
  async getMeta() {
    return { ...this.meta };
  }
  async setMeta(meta: SyncMeta) {
    this.meta = { ...meta };
  }
  async get(path: string) {
    const r = this.files.get(path);
    return r ? { ...r } : undefined;
  }
  async put(rec: FileRecord) {
    this.files.set(rec.path, { ...rec });
  }
  async remove(path: string) {
    this.files.delete(path);
  }
  async all() {
    return [...this.files.values()].map((r) => ({ ...r }));
  }
}

export function isPending(r: FileRecord): boolean {
  return r.local !== r.base;
}
