import { describe, expect, it } from 'vitest';
import type { Row } from '@slate/core';
import {
  compareRows,
  dateKey,
  filterRows,
  filterToString,
  matchesFilter,
  parseFilter,
  parseSort,
  resolveDateToken,
  sortRows,
  sortToString,
} from './query';

const NOW = new Date(2026, 11, 11, 9, 0, 0); // Thu 11 Dec 2026 09:00 local

const r = (id: string, fields: Record<string, string>): Row => ({ id, ...fields });

describe('parseFilter', () => {
  it('parses `in [...]`', () => {
    expect(parseFilter('stage in [Proposal, Active]')).toEqual({
      column: 'stage',
      op: 'in',
      value: 'Proposal, Active',
      values: ['Proposal', 'Active'],
    });
  });

  it('parses `not in [...]` case-insensitively', () => {
    const f = parseFilter('status NOT IN [Done]');
    expect(f?.op).toBe('not in');
    expect(f?.values).toEqual(['Done']);
  });

  it('parses comparison operators', () => {
    expect(parseFilter('status != Done')).toEqual({ column: 'status', op: '!=', value: 'Done', values: undefined });
    expect(parseFilter('due <= today+3')).toEqual({ column: 'due', op: '<=', value: 'today+3', values: undefined });
    expect(parseFilter('name contains acme')).toEqual({ column: 'name', op: 'contains', value: 'acme', values: undefined });
  });

  it('strips surrounding quotes from a value', () => {
    expect(parseFilter('title = "hello world"')?.value).toBe('hello world');
  });

  it('returns null for malformed input', () => {
    expect(parseFilter('')).toBeNull();
    expect(parseFilter('nooperator')).toBeNull();
  });
});

describe('filterToString', () => {
  it('round-trips the seed view strings', () => {
    expect(filterToString(parseFilter('stage in [Proposal, Active]')!)).toBe('stage in [Proposal, Active]');
    expect(filterToString(parseFilter('status != Done')!)).toBe('status != Done');
    expect(filterToString(parseFilter('due <= today+3')!)).toBe('due <= today+3');
  });
});

describe('parseSort / sortToString', () => {
  it('parses and round-trips', () => {
    expect(parseSort('due asc')).toEqual({ column: 'due', dir: 'asc' });
    expect(parseSort('value desc')).toEqual({ column: 'value', dir: 'desc' });
    expect(sortToString(parseSort('due asc')!)).toBe('due asc');
    expect(parseSort('junk')).toBeNull();
  });
});

describe('matchesFilter', () => {
  it('matches `in` membership', () => {
    const f = parseFilter('stage in [Proposal, Active]')!;
    expect(matchesFilter(r('a', { stage: 'Proposal' }), f, NOW)).toBe(true);
    expect(matchesFilter(r('b', { stage: 'Done' }), f, NOW)).toBe(false);
  });

  it('matches `!=`', () => {
    const f = parseFilter('status != Done')!;
    expect(matchesFilter(r('a', { status: 'Todo' }), f, NOW)).toBe(true);
    expect(matchesFilter(r('b', { status: 'Done' }), f, NOW)).toBe(false);
  });

  it('matches `contains` case-insensitively', () => {
    const f = parseFilter('title contains ACME')!;
    expect(matchesFilter(r('a', { title: 'Acme Ltd' }), f, NOW)).toBe(true);
    expect(matchesFilter(r('b', { title: 'Beta' }), f, NOW)).toBe(false);
  });

  it('compares dates with `today+N` at day granularity', () => {
    const f = parseFilter('due <= today+3')!; // on or before 2026-12-14
    expect(matchesFilter(r('a', { due: '2026-12-14' }), f, NOW)).toBe(true);
    expect(matchesFilter(r('b', { due: '2026-12-14T09:00' }), f, NOW)).toBe(true);
    expect(matchesFilter(r('c', { due: '2026-12-15' }), f, NOW)).toBe(false);
  });

  it('compares numbers lexically/numerically for `<=`', () => {
    const f = parseFilter('value <= 1000')!;
    expect(matchesFilter(r('a', { value: '999' }), f, NOW)).toBe(true);
    expect(matchesFilter(r('b', { value: '1001' }), f, NOW)).toBe(false);
  });
});

describe('filterRows / sortRows', () => {
  const rows = [
    r('1', { title: 'B', due: '2026-12-13', value: '10' }),
    r('2', { title: 'A', due: '2026-12-12', value: '2' }),
    r('3', { title: 'C', due: '2026-12-11', value: '100' }),
  ];

  it('filters then sorts without mutating the input', () => {
    const filtered = filterRows(rows, parseFilter('value <= 50'));
    expect(filtered.map((x) => x.id)).toEqual(['1', '2']);
    expect(sortRows(filtered, parseSort('due asc'))!.map((x) => x.id)).toEqual(['2', '1']);
    expect(rows.map((x) => x.id)).toEqual(['1', '2', '3']);
  });

  it('sorts numbers numerically (not lexically)', () => {
    expect(sortRows(rows, parseSort('value asc'))!.map((x) => x.id)).toEqual(['2', '1', '3']);
  });
});

describe('compareRows', () => {
  it('ties break on id for stability', () => {
    const sort = parseSort('status asc')!;
    expect(compareRows(r('b', { status: 'x' }), r('a', { status: 'x' }), sort)).toBeGreaterThan(0);
  });
});

describe('dateKey / resolveDateToken', () => {
  it('extracts a date key from date and datetime values', () => {
    expect(dateKey('2026-12-11')).toBe('2026-12-11');
    expect(dateKey('2026-12-11T17:00')).toBe('2026-12-11');
    expect(dateKey('not a date')).toBeNull();
  });

  it('resolves today offsets', () => {
    expect(resolveDateToken('today', NOW)).toBe('2026-12-11');
    expect(resolveDateToken('today+3', NOW)).toBe('2026-12-14');
    expect(resolveDateToken('today-1', NOW)).toBe('2026-12-10');
    expect(resolveDateToken('2026-12-11', NOW)).toBe('2026-12-11');
  });
});
