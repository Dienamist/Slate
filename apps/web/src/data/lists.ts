import { newRowId, parseList, serializeList, type ListDoc, type Row } from '@slate/core';
import { useEffect, useMemo, useState } from 'react';
import { useFile } from './hooks';
import { updateFile, useSession } from './session';

/**
 * The list mutation API. The grid, quick-add and (later) the AI ops executor all go through
 * these functions, so every change is a normal file write that syncs as one commit.
 */
export function useList(path: string): { doc: ListDoc | null; error: string | null; loading: boolean } {
  const { content, loading } = useFile(path);
  return useMemo(() => {
    if (content === null) return { doc: null, error: loading ? null : 'missing', loading };
    try {
      return { doc: parseList(content), error: null, loading };
    } catch (e) {
      return { doc: null, error: (e as Error).message, loading };
    }
  }, [content, loading]);
}

/**
 * Atomic read-modify-write through the engine (serialized with pulls), so a pull that lands
 * between reading and writing can never be overwritten by a stale copy.
 */
async function mutate(path: string, fn: (doc: ListDoc) => void): Promise<ListDoc> {
  let doc: ListDoc | null = null;
  await updateFile(path, (text) => {
    if (text === null) throw new Error(`${path} does not exist`);
    const d = parseList(text);
    fn(d);
    doc = d;
    const out = serializeList(d);
    return out === text ? text : out;
  });
  if (!doc) throw new Error(`${path} could not be read`);
  return doc;
}

export interface CellConflictInfo {
  row: string;
  key: string;
  mine: string;
}

/** Cells where a concurrent edit from another device won (SPEC §4.4). Re-reads on any change. */
export function useCellConflicts(path: string): CellConflictInfo[] {
  const engine = useSession((s) => s.engine);
  const revision = useSession((s) => s.revision);
  const [list, setList] = useState<CellConflictInfo[]>([]);
  useEffect(() => {
    let live = true;
    if (!engine) {
      setList([]);
      return;
    }
    engine.cellConflicts(path).then((c) => live && setList(c));
    return () => {
      live = false;
    };
  }, [engine, path, revision]);
  return list;
}

export async function resolveCellConflict(path: string, row: string, key: string, keep: 'mine' | 'theirs'): Promise<void> {
  const engine = useSession.getState().engine;
  if (!engine) throw new Error('Slate is locked.');
  await engine.resolveCellConflict(path, row, key, keep);
  window.dispatchEvent(new CustomEvent('slate:local-write'));
}

export function addRow(path: string, values: Record<string, string>, index?: number): Promise<string> {
  let id = '';
  return mutate(path, (doc) => {
    id = newRowId(new Set(doc.rows.map((r) => r.id)));
    const row: Row = { id };
    for (const c of doc.schema.columns) row[c.key] = (values[c.key] ?? '').trim();
    if (index === undefined) doc.rows.push(row);
    else doc.rows.splice(index, 0, row);
  }).then(() => id);
}

export function updateRow(path: string, id: string, set: Record<string, string>): Promise<ListDoc> {
  return mutate(path, (doc) => {
    const row = doc.rows.find((r) => r.id === id);
    if (!row) throw new Error(`row ${id} not found in ${path}`);
    for (const [k, v] of Object.entries(set)) if (k !== 'id') row[k] = v;
  });
}

/** Set many cells at once (paste). `cells` is keyed by row id, then column key. */
export function updateCells(path: string, cells: Record<string, Record<string, string>>, newRows: Array<Record<string, string>> = []): Promise<ListDoc> {
  return mutate(path, (doc) => {
    for (const row of doc.rows) {
      const set = cells[row.id];
      if (set) for (const [k, v] of Object.entries(set)) if (k !== 'id') row[k] = v;
    }
    const taken = new Set(doc.rows.map((r) => r.id));
    for (const values of newRows) {
      const id = newRowId(taken);
      taken.add(id);
      const row: Row = { id };
      for (const c of doc.schema.columns) row[c.key] = values[c.key] ?? '';
      doc.rows.push(row);
    }
  });
}

export function deleteRows(path: string, ids: string[]): Promise<{ removed: Array<{ index: number; row: Row }> }> {
  const removed: Array<{ index: number; row: Row }> = [];
  return mutate(path, (doc) => {
    const set = new Set(ids);
    doc.rows.forEach((row, index) => set.has(row.id) && removed.push({ index, row }));
    doc.rows = doc.rows.filter((r) => !set.has(r.id));
  }).then(() => ({ removed }));
}

/** Undo for deleteRows (5-second toast). */
export function restoreRows(path: string, removed: Array<{ index: number; row: Row }>): Promise<ListDoc> {
  return mutate(path, (doc) => {
    for (const { index, row } of [...removed].sort((a, b) => a.index - b.index)) {
      if (!doc.rows.some((r) => r.id === row.id)) doc.rows.splice(Math.min(index, doc.rows.length), 0, row);
    }
  });
}

export function updateSchema(path: string, fn: (doc: ListDoc) => void): Promise<ListDoc> {
  return mutate(path, fn);
}
