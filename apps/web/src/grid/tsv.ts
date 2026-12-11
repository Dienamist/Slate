/**
 * TSV / CSV parse and serialize (WP-07). Cells containing the delimiter, quotes or
 * newlines are quoted the way Google Sheets / Excel do, so copy/paste round-trips.
 * Pure functions; unit-tested without a DOM.
 */

export type Delimiter = '\t' | ',';

function quoteField(value: string, delim: string): string {
  if (
    value.includes('"') ||
    value.includes(delim) ||
    value.includes('\n') ||
    value.includes('\r') ||
    value.startsWith(' ') ||
    value.endsWith(' ')
  ) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function serializeDelimited(rows: string[][], delim: string, eol: string): string {
  return rows.map((r) => r.map((c) => quoteField(c, delim)).join(delim)).join(eol);
}

export function serializeTsv(rows: string[][]): string {
  return serializeDelimited(rows, '\t', '\n');
}

export function serializeCsv(rows: string[][]): string {
  return serializeDelimited(rows, ',', '\r\n');
}

function parseDelimited(text: string, delim: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  let i = 0;
  const n = text.length;
  while (i < n) {
    const ch = text[i] ?? '';
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      cell += ch;
      i += 1;
      continue;
    }
    if (ch === '"' && cell === '') {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (ch === delim) {
      row.push(cell);
      cell = '';
      i += 1;
      continue;
    }
    if (ch === '\n') {
      row.push(cell);
      cell = '';
      rows.push(row);
      row = [];
      i += 1;
      continue;
    }
    if (ch === '\r') {
      i += 1;
      continue;
    }
    cell += ch;
    i += 1;
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  while (rows.length && rows[rows.length - 1]!.every((c) => c === '')) rows.pop();
  return rows;
}

export function parseTsv(text: string): string[][] {
  return parseDelimited(text, '\t');
}

export function parseCsv(text: string): string[][] {
  return parseDelimited(text, ',');
}

/** Parse pasted / imported table text, detecting the delimiter from the first line. */
export function parseTable(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const tabs = (firstLine.match(/\t/g) ?? []).length;
  const commas = (firstLine.match(/,/g) ?? []).length;
  return parseDelimited(text, tabs >= commas ? '\t' : ',');
}
