import { parse as parseYaml } from 'yaml';
import { joinFrontmatter, splitFrontmatter, yamlScalar } from './frontmatter';

/**
 * List file format (SPEC §4.2): YAML frontmatter holds the schema; a GFM table holds the rows.
 * Canonical output: unpadded cells (`| a | b |`), `| --- |` separators, LF line endings,
 * `|` escaped as `\|`, newlines inside a cell as `<br>`. Hand-edited files are only
 * normalized when the app makes a real edit (never on read).
 */
export const COLUMN_TYPES = [
  'text',
  'number',
  'currency',
  'date',
  'datetime',
  'select',
  'multiselect',
  'checkbox',
  'url',
  'email',
  'phone',
  'relation',
] as const;
export type ColumnType = (typeof COLUMN_TYPES)[number];

export interface Column {
  key: string;
  label: string;
  type: ColumnType;
  width?: number;
  pinned?: boolean;
  hidden?: boolean;
  options?: string[];
  currency?: string;
  list?: string; // relation target path
  total?: 'sum' | 'avg' | 'count' | 'min' | 'max';
}

export interface View {
  name: string;
  filter?: string;
  sort?: string;
  group?: string;
}

export interface ListSchema {
  title: string;
  columns: Column[];
  views: View[];
}

export type Row = { id: string } & Record<string, string>;

export interface ListDoc {
  schema: ListSchema;
  rows: Row[];
  /** Raw frontmatter as read; reused verbatim on write unless the schema changed. */
  rawFrontmatter: string | null;
  /** Schema as parsed from rawFrontmatter, to detect schema edits. */
  rawSchemaKey: string | null;
  /** Table columns that exist in the file but not in the schema (kept, never dropped). */
  extraKeys: string[];
}

const COLUMN_KEYS: Array<keyof Column> = ['key', 'label', 'type', 'width', 'pinned', 'hidden', 'options', 'currency', 'list', 'total'];

export class ListFormatError extends Error {}

export function isListFile(text: string): boolean {
  const { yaml } = splitFrontmatter(text);
  return yaml !== null && /^type:\s*list\s*$/m.test(yaml);
}

function schemaKey(s: ListSchema): string {
  return JSON.stringify(s);
}

function normalizeSchema(data: unknown): ListSchema {
  if (!data || typeof data !== 'object') throw new ListFormatError('frontmatter is not a mapping');
  const d = data as Record<string, unknown>;
  if (d.type !== 'list') throw new ListFormatError('not a list file');
  const cols = Array.isArray(d.columns) ? d.columns : [];
  const columns: Column[] = cols.map((c, i) => {
    const o = (c ?? {}) as Record<string, unknown>;
    const key = String(o.key ?? `col${i + 1}`);
    const type = (COLUMN_TYPES as readonly string[]).includes(String(o.type)) ? (o.type as ColumnType) : 'text';
    const col: Column = { key, label: String(o.label ?? key), type };
    if (typeof o.width === 'number') col.width = o.width;
    if (o.pinned === true) col.pinned = true;
    if (o.hidden === true) col.hidden = true;
    if (Array.isArray(o.options)) col.options = o.options.map(String);
    if (o.currency != null) col.currency = String(o.currency);
    if (o.list != null) col.list = String(o.list);
    if (typeof o.total === 'string' && ['sum', 'avg', 'count', 'min', 'max'].includes(o.total)) col.total = o.total as Column['total'];
    return col;
  });
  const views: View[] = (Array.isArray(d.views) ? d.views : []).map((v) => {
    const o = (v ?? {}) as Record<string, unknown>;
    const view: View = { name: String(o.name ?? 'View') };
    if (o.filter != null) view.filter = String(o.filter);
    if (o.sort != null) view.sort = String(o.sort);
    if (o.group != null) view.group = String(o.group);
    return view;
  });
  return { title: String(d.title ?? 'List'), columns, views };
}

// ── table cells ─────────────────────────────────────────────────────────────

export function escapeCell(v: string): string {
  return v.replace(/\r?\n/g, '<br>').replace(/\|/g, '\\|');
}

export function unescapeCell(v: string): string {
  return v.replace(/\\\|/g, '|').replace(/<br>/g, '\n');
}

/** Split a table row on unescaped pipes. */
export function splitRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells: string[] = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\\' && s[i + 1] === '|') {
      cur += '\\|';
      i++;
    } else if (ch === '|') {
      cells.push(cur);
      cur = '';
    } else cur += ch;
  }
  cells.push(cur);
  return cells.map((c) => unescapeCell(c.trim()));
}

function rowLine(cells: string[]): string {
  return `| ${cells.map(escapeCell).join(' | ')} |`;
}

// ── parse / serialize ──────────────────────────────────────────────────────

export function parseList(text: string): ListDoc {
  const { yaml, body } = splitFrontmatter(text);
  if (yaml === null) throw new ListFormatError('missing frontmatter');
  let data: unknown;
  try {
    data = parseYaml(yaml);
  } catch (err) {
    throw new ListFormatError(`bad frontmatter: ${(err as Error).message}`);
  }
  const schema = normalizeSchema(data);

  const lines = body.split(/\r?\n/).filter((l) => l.trim().startsWith('|'));
  let header: string[] = ['id', ...schema.columns.map((c) => c.key)];
  let dataLines = lines;
  if (lines.length >= 2 && /^\s*\|?\s*:?-{3,}/.test(lines[1] ?? '')) {
    header = splitRow(lines[0] ?? '');
    dataLines = lines.slice(2);
  } else if (lines.length >= 1 && splitRow(lines[0] ?? '')[0] === 'id') {
    header = splitRow(lines[0] ?? '');
    dataLines = lines.slice(1);
  }
  const known = new Set(schema.columns.map((c) => c.key));
  const extraKeys = header.filter((h) => h !== 'id' && h !== '' && !known.has(h));
  const used = new Set<string>();
  const rows: Row[] = dataLines.map((line) => {
    const cells = splitRow(line);
    const row: Row = { id: '' };
    header.forEach((h, i) => {
      if (h) row[h] = cells[i] ?? '';
    });
    for (const c of schema.columns) row[c.key] ??= '';
    if (!row.id || used.has(row.id)) row.id = newRowId(used);
    used.add(row.id);
    return row;
  });
  return { schema, rows, rawFrontmatter: yaml, rawSchemaKey: schemaKey(schema), extraKeys };
}

export function emitSchemaYaml(s: ListSchema): string {
  const col = (c: Column) => {
    const parts: string[] = [];
    for (const k of COLUMN_KEYS) {
      const v = c[k];
      if (v === undefined || v === false) continue;
      parts.push(`${k}: ${Array.isArray(v) ? `[${v.map((x) => yamlScalar(x)).join(', ')}]` : yamlScalar(v as string | number | boolean)}`);
    }
    return `  - { ${parts.join(', ')} }`;
  };
  const view = (v: View) => {
    const parts = [`name: ${yamlScalar(v.name)}`];
    if (v.filter !== undefined) parts.push(`filter: ${JSON.stringify(v.filter)}`);
    if (v.sort !== undefined) parts.push(`sort: ${JSON.stringify(v.sort)}`);
    if (v.group !== undefined) parts.push(`group: ${JSON.stringify(v.group)}`);
    return `  - { ${parts.join(', ')} }`;
  };
  const out = ['type: list', `title: ${yamlScalar(s.title)}`, 'columns:', ...s.columns.map(col)];
  if (s.views.length) out.push('views:', ...s.views.map(view));
  return out.join('\n');
}

export function serializeList(doc: ListDoc): string {
  const yaml = doc.rawFrontmatter !== null && doc.rawSchemaKey === schemaKey(doc.schema) ? doc.rawFrontmatter : emitSchemaYaml(doc.schema);
  const keys = ['id', ...doc.schema.columns.map((c) => c.key), ...doc.extraKeys];
  const lines = [rowLine(keys), `| ${keys.map(() => '---').join(' | ')} |`, ...doc.rows.map((r) => rowLine(keys.map((k) => r[k] ?? '')))];
  return joinFrontmatter(yaml, `${lines.join('\n')}\n`);
}

export function newList(schema: ListSchema): ListDoc {
  return { schema, rows: [], rawFrontmatter: null, rawSchemaKey: null, extraKeys: [] };
}

const ID_ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';

export function newRowId(taken: Set<string> | { has(id: string): boolean }, rand: () => number = Math.random): string {
  for (;;) {
    let id = '';
    for (let i = 0; i < 4; i++) id += ID_ALPHABET[Math.floor(rand() * ID_ALPHABET.length)];
    if (!taken.has(id)) return id;
  }
}
