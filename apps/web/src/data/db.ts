import type { FileRecord, SealedSecret, SyncMeta, SyncStore } from '@slate/core';
import { EMPTY_META } from '@slate/core';
import Dexie, { type EntityTable } from 'dexie';

interface KV {
  key: string;
  value: unknown;
}

/** IndexedDB cache + write queue (SPEC §4.3) and the sealed-secret vault (SPEC §11). */
class SlateDB extends Dexie {
  files!: EntityTable<FileRecord, 'path'>;
  kv!: EntityTable<KV, 'key'>;
  constructor() {
    super('slate');
    this.version(1).stores({ files: 'path', kv: 'key' });
  }
}

export const db = new SlateDB();

export async function kvGet<T>(key: string): Promise<T | undefined> {
  return (await db.kv.get(key))?.value as T | undefined;
}

export async function kvSet(key: string, value: unknown): Promise<void> {
  await db.kv.put({ key, value });
}

export async function kvDel(key: string): Promise<void> {
  await db.kv.delete(key);
}

export class DexieStore implements SyncStore {
  async getMeta(): Promise<SyncMeta> {
    return { ...EMPTY_META, ...((await kvGet<SyncMeta>('sync.meta')) ?? {}) };
  }
  async setMeta(meta: SyncMeta): Promise<void> {
    await kvSet('sync.meta', meta);
  }
  async get(path: string) {
    return db.files.get(path);
  }
  async put(rec: FileRecord) {
    await db.files.put(rec);
  }
  async remove(path: string) {
    await db.files.delete(path);
  }
  async all() {
    return db.files.toArray();
  }
}

export interface Connection {
  owner: string;
  repo: string;
  branch: string;
  device: string;
  token: SealedSecret;
  autoLockMin: number; // 0 = never
}

export async function wipeLocalData(): Promise<void> {
  await db.delete();
  await db.open();
}
