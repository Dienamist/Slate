import { markSorted, parseInbox } from '../inbox';
import { isListFile, newRowId, parseList, serializeList, type Column, type ListDoc } from '../formats/list';
import { isWriteOp, type Op } from './ops';

/**
 * Runs accepted AI ops against the notes (SPEC §8.2). Same rules as the UI: rows go through the list
 * format, unknown columns are dropped, select values must be one of the options, dates must be dates.
 * Nothing outside business/, school/, tasks/ lists and notes/*.md can be written.
 */
export interface FileAccess {
  read(path: string): Promise<string | null>;
  /** Atomic read-modify-write; returning the same text means "no change". */
  update(path: string, fn: (current: string | null) => string | null): Promise<string | null>;
}

export interface OpResult {
  op: Op;
  ok: boolean;
  /** Plain-English reason when not applied. */
  error?: string;
  /** Row id created or changed. */
  id?: string;
  /** Columns the AI used that the list doesn't have (dropped). */
  dropped?: string[];
}

export const TASKS_PATH = 'tasks/tasks.md';
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2})?$/;

class OpError extends Error {}

/** Check and normalize values for a list's columns. Throws OpError with a readable reason. */
export function cleanValues(doc: ListDoc, values: Record<string, string>): { clean: Record<string, string>; dropped: string[] } {
  const byKey = new Map<string, Column>(doc.schema.columns.map((c) => [c.key, c]));
  const byLabel = new Map<string, Column>(doc.schema.columns.map((c) => [c.label.toLowerCase(), c]));
  const clean: Record<string, string> = {};
  const dropped: string[] = [];
  for (const [rawKey, rawValue] of Object.entries(values)) {
    const col = byKey.get(rawKey) ?? byLabel.get(rawKey.toLowerCase());
    if (!col || rawKey === 'id') {
      dropped.push(rawKey);
      continue;
    }
    const v = rawValue.replace(/\r?\n/g, ' ').trim();
    if (v !== '') {
      if (col.type === 'select' && col.options?.length) {
        const match = col.options.find((o) => o.toLowerCase() === v.toLowerCase());
        if (!match) throw new OpError(`"${v}" is not an option for ${col.label} (${col.options.join(', ')})`);
        clean[col.key] = match;
        continue;
      }
      if (col.type === 'date' && !DATE.test(v)) throw new OpError(`${col.label} must be a date like 2026-12-15, got "${v}"`);
      if (col.type === 'datetime' && !DATETIME.test(v)) throw new OpError(`${col.label} must be a date and time like 2026-12-15T17:00, got "${v}"`);
      if ((col.type === 'number' || col.type === 'currency') && !Number.isFinite(Number(v.replace(/,/g, '')))) {
        throw new OpError(`${col.label} must be a number, got "${v}"`);
      }
      if (col.type === 'checkbox') {
        clean[col.key] = /^(true|yes|1|x|done)$/i.test(v) ? 'true' : 'false';
        continue;
      }
    }
    clean[col.key] = v;
  }
  return { clean, dropped };
}

async function applyListOp(files: FileAccess, path: string, fn: (doc: ListDoc) => string | undefined): Promise<string | undefined> {
  let id: string | undefined;
  let missing = false;
  await files.update(path, (text) => {
    if (text === null || !isListFile(text)) {
      missing = true;
      return text;
    }
    const doc = parseList(text);
    id = fn(doc);
    const out = serializeList(doc);
    return out === text ? text : out;
  });
  if (missing) throw new OpError(`${path} is not a list in your notes`);
  return id;
}

async function applyOne(op: Op, files: FileAccess): Promise<OpResult> {
  if (!isWriteOp(op)) return { op, ok: true };
  let dropped: string[] = [];
  switch (op.op) {
    case 'add_row':
    case 'add_task': {
      const path = op.op === 'add_task' ? TASKS_PATH : op.list;
      const id = await applyListOp(files, path, (doc) => {
        const r = cleanValues(doc, op.values);
        dropped = r.dropped;
        if (Object.values(r.clean).every((v) => v === '')) throw new OpError('nothing to add: none of the values match this list');
        const rowId = newRowId(new Set(doc.rows.map((row) => row.id)));
        const row: Record<string, string> = { id: rowId };
        for (const c of doc.schema.columns) row[c.key] = r.clean[c.key] ?? '';
        doc.rows.push(row as ListDoc['rows'][number]);
        return rowId;
      });
      return { op, ok: true, id, dropped };
    }
    case 'update_row': {
      await applyListOp(files, op.list, (doc) => {
        const row = doc.rows.find((r) => r.id === op.id);
        if (!row) throw new OpError(`row ${op.id} is no longer in ${op.list}`);
        const r = cleanValues(doc, op.set);
        dropped = r.dropped;
        for (const [k, v] of Object.entries(r.clean)) row[k] = v;
        return op.id;
      });
      return { op, ok: true, id: op.id, dropped };
    }
    case 'append_note': {
      const md = op.markdown.trim();
      await files.update(op.path, (text) => {
        if (text === null || text.trim() === '') return `${md}\n`;
        return `${text.replace(/\s+$/, '')}\n\n${md}\n`;
      });
      return { op, ok: true };
    }
  }
}

/**
 * Apply accepted ops in order. Each op either fully applies or not at all; one failure doesn't stop
 * the rest. Captures that applied ops came `from` get marked sorted in the inbox file.
 */
export async function applyOps(ops: Op[], files: FileAccess, inbox?: { path: string; captureLines: number[] }): Promise<OpResult[]> {
  const results: OpResult[] = [];
  for (const op of ops) {
    try {
      results.push(await applyOne(op, files));
    } catch (err) {
      if (err instanceof OpError) results.push({ op, ok: false, error: err.message });
      else results.push({ op, ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
  if (inbox) {
    const lines = new Set<number>();
    for (const r of results) {
      if (!r.ok || !isWriteOp(r.op)) continue;
      for (const n of r.op.from) {
        const line = inbox.captureLines[n - 1];
        if (line !== undefined) lines.add(line);
      }
    }
    if (lines.size) {
      await files.update(inbox.path, (text) => (text === null ? null : markSorted(text, [...lines])));
    }
  }
  return results;
}

/** Inbox lines of the unsorted captures, in the order they're numbered (1-based) in prompts. */
export function unsortedCaptures(inboxText: string | null): Array<{ n: number; line: number; time: string; kind: string; text: string }> {
  if (!inboxText) return [];
  return parseInbox(inboxText)
    .filter((c) => !c.sorted)
    .map((c, i) => ({ n: i + 1, line: c.line, time: c.time, kind: c.kind, text: c.text }));
}
