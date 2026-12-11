import { describe, expect, it } from 'vitest';
import { parseCsv, parseTable, parseTsv, serializeCsv, serializeTsv } from './tsv';

describe('serializeTsv', () => {
  it('joins cells with tabs and rows with newlines', () => {
    expect(serializeTsv([['a', 'b'], ['c', 'd']])).toBe('a\tb\nc\td');
  });

  it('quotes cells containing tabs, quotes or newlines', () => {
    expect(serializeTsv([['a\tb', 'say "hi"']])).toBe('"a\tb"\t"say ""hi"""');
    expect(serializeTsv([['line1\nline2']])).toBe('"line1\nline2"');
  });
});

describe('parseTsv', () => {
  it('round-trips a simple grid', () => {
    const grid = [['a', 'b'], ['c', 'd']];
    expect(parseTsv(serializeTsv(grid))).toEqual(grid);
  });

  it('parses quoted cells with tabs, quotes and newlines', () => {
    const text = '"a\tb"\t"say ""hi"""\n"x\ny"\tz';
    expect(parseTsv(text)).toEqual([['a\tb', 'say "hi"'], ['x\ny', 'z']]);
  });
});

describe('serializeCsv / parseCsv', () => {
  it('round-trips CSV with commas and quotes', () => {
    const grid = [['a,b', 'c'], ['"d"', 'e f']];
    expect(parseCsv(serializeCsv(grid))).toEqual(grid);
  });

  it('uses CRLF line endings and quotes commas', () => {
    expect(serializeCsv([['a,b', 'c']])).toBe('"a,b",c');
  });

  it('handles Windows CRLF input', () => {
    expect(parseCsv('a,b\r\nc,d')).toEqual([['a', 'b'], ['c', 'd']]);
  });
});

describe('parseTable', () => {
  it('detects tabs vs commas', () => {
    expect(parseTable('a\tb\nc\td')).toEqual([['a', 'b'], ['c', 'd']]);
    expect(parseTable('a,b\nc,d')).toEqual([['a', 'b'], ['c', 'd']]);
  });

  it('ignores trailing empty lines', () => {
    expect(parseTable('a,b\nc,d\n\n')).toEqual([['a', 'b'], ['c', 'd']]);
  });
});
