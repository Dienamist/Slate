import { describe, expect, it } from 'vitest';
import type { Column } from '@slate/core';
import { fitWidths, MIN_WIDTH } from './layout';

const cols = (ws: Array<number | undefined>): Column[] => ws.map((w, i) => ({ key: `c${i}`, label: `C${i}`, type: 'text', ...(w ? { width: w } : {}) }));
const sum = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);

describe('fitWidths', () => {
  it('fits 8 columns into an iPad-landscape grid exactly', () => {
    const m = fitWidths(cols([240, undefined, undefined, undefined, undefined, undefined, undefined, undefined]), 976);
    expect(sum(m)).toBe(976);
    expect(Math.min(...m.values())).toBeGreaterThanOrEqual(MIN_WIDTH);
    expect(m.get('c0')!).toBeGreaterThan(m.get('c1')!);
  });
  it('stretches few columns to fill the row', () => {
    expect(sum(fitWidths(cols([undefined, undefined, undefined]), 900))).toBe(900);
  });
  it('never goes below the minimum; overflows (scrolls) instead', () => {
    const m = fitWidths(cols(Array(12).fill(undefined)), 600);
    expect(Math.min(...m.values())).toBe(MIN_WIDTH);
    expect(sum(m)).toBe(12 * MIN_WIDTH);
  });
  it('uses base widths before the container is measured', () => {
    expect(fitWidths(cols([200, undefined]), 0).get('c0')).toBe(200);
  });
});
