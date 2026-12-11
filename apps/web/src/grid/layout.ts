import type { Column } from '@slate/core';

export const BASE_WIDTH = 150;
export const MIN_WIDTH = 96;

/**
 * Fit columns to the visible width so every column shows at once when it can.
 * Wider-than-screen: shrink proportionally, never below MIN_WIDTH (then the grid scrolls).
 * Narrower-than-screen: stretch proportionally to fill the row.
 */
export function fitWidths(columns: Column[], available: number): Map<string, number> {
  const base = columns.map((c) => Math.max(MIN_WIDTH, c.width ?? BASE_WIDTH));
  const total = base.reduce((a, b) => a + b, 0);
  const out = new Map<string, number>();
  if (columns.length === 0) return out;
  if (!(available > 0) || total === 0) {
    columns.forEach((c, i) => out.set(c.key, base[i] ?? BASE_WIDTH));
    return out;
  }
  const scale = available / total;
  let widths = base.map((w) => Math.max(MIN_WIDTH, Math.floor(w * scale)));
  // Shrinking can be undone by the MIN_WIDTH floor; take the excess from columns above the floor.
  let excess = widths.reduce((a, b) => a + b, 0) - available;
  while (excess > 0) {
    const flexible = widths.filter((w) => w > MIN_WIDTH).length;
    if (flexible === 0) break;
    const cut = Math.max(1, Math.ceil(excess / flexible));
    widths = widths.map((w) => {
      if (w <= MIN_WIDTH || excess <= 0) return w;
      const d = Math.min(cut, w - MIN_WIDTH, excess);
      excess -= d;
      return w - d;
    });
  }
  // Rounding leaves a few px; give them to the first column so the row is flush.
  const slack = available - widths.reduce((a, b) => a + b, 0);
  if (slack > 0 && widths.length) widths[0] = (widths[0] ?? 0) + slack;
  columns.forEach((c, i) => out.set(c.key, widths[i] ?? MIN_WIDTH));
  return out;
}
