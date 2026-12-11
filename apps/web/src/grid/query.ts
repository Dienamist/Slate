import type { Row } from '@slate/core';

/**
 * List filter / sort / group query language (WP-07). The seed views use strings like
 * `stage in [Proposal, Active]`, `status != Done`, `due <= today+3` and `due asc`.
 * Everything here is pure so it can be unit-tested without a DOM.
 */

export type SortDir = 'asc' | 'desc';

export interface Sort {
  column: string;
  dir: SortDir;
}

export type FilterOp = '=' | '!=' | 'contains' | '<=' | '>=' | 'in' | 'not in';

export interface Filter {
  column: string;
  op: FilterOp;
  value: string;
  values?: string[];
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}/;

function stripQuotes(value: string): string {
  const v = value.trim();
  if (v.length >= 2 && ((v[0] === '"' && v[v.length - 1] === '"') || (v[0] === "'" && v[v.length - 1] === "'"))) {
    return v.slice(1, -1);
  }
  return v;
}

/** Date-granularity key for ISO date / datetime values, else null. */
export function dateKey(value: string): string | null {
  return DATE_RE.test(value) ? value.slice(0, 10) : null;
}

/** Resolve `today` / `today+N` / `today-N` to a `YYYY-MM-DD` string (everything else passes through). */
export function resolveDateToken(value: string, now: Date = new Date()): string {
  const m = /^today([+-]\d+)?$/.exec(value.trim());
  if (!m) return value;
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (m[1]) d.setDate(d.getDate() + Number(m[1]));
  const p = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function parseFilter(input: string): Filter | null {
  const s = input.trim();
  if (!s) return null;
  const inMatch = /^(\S+)\s+(not\s+in|in)\s*\[([^\]]*)\]$/i.exec(s);
  if (inMatch) {
    const op: FilterOp = /not/i.test(inMatch[2] ?? '') ? 'not in' : 'in';
    const values = (inMatch[3] ?? '')
      .split(',')
      .map(stripQuotes)
      .map((v) => v.trim())
      .filter(Boolean);
    return { column: inMatch[1] ?? '', op, value: values.join(', '), values };
  }
  const m = /^(\S+)\s*(!=|<=|>=|=|contains)\s+(.+)$/.exec(s);
  if (!m) return null;
  const op = (m[2] ?? '=') as FilterOp;
  return { column: m[1] ?? '', op, value: stripQuotes(m[3] ?? '') };
}

export function filterToString(filter: Filter): string {
  if (filter.op === 'in' || filter.op === 'not in') {
    const values = filter.values ?? filter.value.split(',').map((v) => v.trim()).filter(Boolean);
    return `${filter.column} ${filter.op} [${values.join(', ')}]`;
  }
  return `${filter.column} ${filter.op} ${filter.value}`;
}

export function parseSort(input: string): Sort | null {
  const m = /^(\S+)\s+(asc|desc)$/i.exec(input.trim());
  if (!m) return null;
  return { column: m[1] ?? '', dir: (m[2] ?? 'asc').toLowerCase() as SortDir };
}

export function sortToString(sort: Sort): string {
  return `${sort.column} ${sort.dir}`;
}

export function matchesFilter(row: Row, filter: Filter, now: Date = new Date()): boolean {
  const cell = row[filter.column] ?? '';
  if (filter.op === 'in' || filter.op === 'not in') {
    const values = filter.values ?? filter.value.split(',').map((v) => v.trim()).filter(Boolean);
    const hit = values.includes(cell);
    return filter.op === 'in' ? hit : !hit;
  }
  const target = resolveDateToken(filter.value, now);
  const cellK = dateKey(cell);
  const targetK = dateKey(target);
  const comparable = cellK !== null && targetK !== null;
  const a = comparable ? (cellK as string) : cell;
  const b = comparable ? (targetK as string) : target;
  switch (filter.op) {
    case '=':
      return a === b;
    case '!=':
      return a !== b;
    case 'contains':
      return cell.toLowerCase().includes(target.toLowerCase());
    case '<=':
      return compareCell(a, b) <= 0;
    case '>=':
      return compareCell(a, b) >= 0;
    default:
      return false;
  }
}

export function compareCell(a: string, b: string): number {
  if (a !== '' && b !== '') {
    const an = Number(a);
    const bn = Number(b);
    if (Number.isFinite(an) && Number.isFinite(bn)) return an - bn;
  }
  return a < b ? -1 : a > b ? 1 : 0;
}

export function compareRows(a: Row, b: Row, sort: Sort): number {
  const cmp = compareCell(a[sort.column] ?? '', b[sort.column] ?? '');
  if (cmp !== 0) return sort.dir === 'asc' ? cmp : -cmp;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function filterRows(rows: Row[], filter: Filter | null, now: Date = new Date()): Row[] {
  if (!filter) return rows;
  return rows.filter((r) => matchesFilter(r, filter, now));
}

export function sortRows(rows: Row[], sort: Sort | null): Row[] {
  if (!sort) return rows;
  return [...rows].sort((a, b) => compareRows(a, b, sort));
}
