import { isListFile, parseList, serializeList, type ListDoc, type Row } from './list';

export interface CellConflict {
  row: string;
  key: string;
  /** The losing (local) value, one tap away in the UI. */
  mine: string;
}

export interface ListMergeResult {
  text: string;
  conflict: boolean;
  cellConflicts: CellConflict[];
}

/**
 * Row-level merge by id, then cell-level against the base (SPEC §4.4).
 * Same cell changed on both sides → remote wins, the local value is reported as a CellConflict.
 * An edit beats a delete. Row order follows theirs; my new rows keep their position after
 * the row that preceded them locally.
 */
export function mergeLists(baseText: string, mineText: string, theirsText: string): ListMergeResult {
  if (!isListFile(mineText) || !isListFile(theirsText)) return { text: theirsText, conflict: false, cellConflicts: [] };
  const mine = parseList(mineText);
  const theirs = parseList(theirsText);
  const base = baseText && isListFile(baseText) ? parseList(baseText) : null;

  const baseRows = new Map((base?.rows ?? []).map((r) => [r.id, r]));
  const mineRows = new Map(mine.rows.map((r) => [r.id, r]));
  const theirRows = new Map(theirs.rows.map((r) => [r.id, r]));

  // Schema: whoever changed it wins; both changed → remote wins.
  const schemaDoc: ListDoc =
    base && JSON.stringify(theirs.schema) === JSON.stringify(base.schema) && JSON.stringify(mine.schema) !== JSON.stringify(base.schema) ? mine : theirs;
  const keys = new Set<string>(['id', ...schemaDoc.schema.columns.map((c) => c.key), ...mine.extraKeys, ...theirs.extraKeys]);

  const cellConflicts: CellConflict[] = [];
  const merged = new Map<string, Row>();

  const ids = new Set([...mineRows.keys(), ...theirRows.keys()]);
  for (const id of ids) {
    const b = baseRows.get(id);
    const m = mineRows.get(id);
    const t = theirRows.get(id);
    if (m && t) {
      const row: Row = { id };
      for (const k of keys) {
        if (k === 'id') continue;
        const bv = b?.[k] ?? '';
        const mv = m[k] ?? '';
        const tv = t[k] ?? '';
        if (mv === tv || mv === bv) row[k] = tv;
        else if (tv === bv) row[k] = mv;
        else {
          row[k] = tv;
          cellConflicts.push({ row: id, key: k, mine: mv });
        }
      }
      merged.set(id, row);
    } else if (m && !t) {
      // Deleted remotely. Keep only if it is new here or I edited it.
      if (!b || !sameRow(b, m, keys)) merged.set(id, m);
    } else if (t && !m) {
      // Deleted locally. Keep if it is new there or they edited it.
      if (!b || !sameRow(b, t, keys)) merged.set(id, t);
    }
  }

  // Order: theirs, then splice in my-only rows after their local predecessor.
  const order = theirs.rows.map((r) => r.id).filter((id) => merged.has(id));
  let prev: string | null = null;
  for (const r of mine.rows) {
    if (merged.has(r.id) && !order.includes(r.id)) {
      const at = prev === null ? 0 : order.indexOf(prev) + 1;
      order.splice(at > 0 ? at : prev === null ? 0 : order.length, 0, r.id);
    }
    if (order.includes(r.id)) prev = r.id;
  }

  const out: ListDoc = {
    ...schemaDoc,
    extraKeys: [...new Set([...schemaDoc.extraKeys, ...mine.extraKeys, ...theirs.extraKeys])].filter(
      (k) => !schemaDoc.schema.columns.some((c) => c.key === k),
    ),
    rows: order.map((id) => merged.get(id)!),
  };
  return { text: serializeList(out), conflict: false, cellConflicts };
}

function sameRow(a: Row, b: Row, keys: Set<string>): boolean {
  for (const k of keys) if ((a[k] ?? '') !== (b[k] ?? '')) return false;
  return true;
}
