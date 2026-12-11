import type { Column, Row } from '@slate/core';

/**
 * Display formatting for grid cells (WP-07): currency with thousands separators
 * and the currency code, dates as `Thu 11 Dec`, datetimes with HH:MM, checkbox as
 * a pixel square (handled by the renderer), and url/email/phone as links.
 */

export function formatCurrency(value: string, code?: string): string {
  if (value === '') return '';
  const n = Number(value);
  if (!Number.isFinite(n)) return value;
  const grouped = n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  return code ? `${grouped} ${code}` : grouped;
}

export function formatDate(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) return value;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(d.getTime())) return value;
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).format(d);
}

export function formatDateTime(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(value);
  if (!m) return formatDate(value);
  const date = formatDate(`${m[1]}-${m[2]}-${m[3]}`);
  return `${date} ${m[4]}:${m[5]}`;
}

export function formatNumber(value: string): string {
  if (value === '') return '';
  const n = Number(value);
  return Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: 4 }) : value;
}

/** The visible text for a cell, given a relation label lookup. */
export function cellText(row: Row, column: Column, relationLabel?: (id: string) => string): string {
  const value = row[column.key] ?? '';
  switch (column.type) {
    case 'currency':
      return formatCurrency(value, column.currency);
    case 'date':
      return formatDate(value);
    case 'datetime':
      return formatDateTime(value);
    case 'number':
      return formatNumber(value);
    case 'relation':
      return relationLabel ? relationLabel(value) : value;
    default:
      return value;
  }
}

export type TotalKind = NonNullable<Column['total']>;

function numeric(values: string[]): number[] {
  const out: number[] = [];
  for (const v of values) {
    if (v === '') continue;
    const n = Number(v);
    if (Number.isFinite(n)) out.push(n);
  }
  return out;
}

/** Totals footer value for a column (WP-07 §header menu). */
export function computeTotal(rows: Row[], column: Column): string {
  const values = rows.map((r) => r[column.key] ?? '');
  const nums = numeric(values);
  const total = column.total;
  if (!total) return '';
  switch (total) {
    case 'count':
      return String(values.filter((v) => v !== '').length);
    case 'sum': {
      const sum = nums.reduce((a, b) => a + b, 0);
      return column.type === 'currency' ? formatCurrency(String(sum), column.currency) : String(sum);
    }
    case 'avg': {
      if (nums.length === 0) return '';
      const avg = nums.reduce((a, b) => a + b, 0) / nums.length;
      return column.type === 'currency' ? formatCurrency(String(avg), column.currency) : String(avg);
    }
    case 'min': {
      if (nums.length === 0) return '';
      const v = Math.min(...nums);
      return column.type === 'currency' ? formatCurrency(String(v), column.currency) : String(v);
    }
    case 'max': {
      if (nums.length === 0) return '';
      const v = Math.max(...nums);
      return column.type === 'currency' ? formatCurrency(String(v), column.currency) : String(v);
    }
    default:
      return '';
  }
}
