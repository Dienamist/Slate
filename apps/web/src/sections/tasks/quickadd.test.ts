import { describe, expect, it } from 'vitest';
import { formatDateTime, parseQuickAdd } from './quickadd';

// Fixed reference date so the parse is deterministic regardless of when tests run.
const NOW = new Date(2026, 11, 11, 9, 0, 0); // Thu 11 Dec 2026 09:00 local

describe('parseQuickAdd', () => {
  it('parses the canonical example', () => {
    const r = parseQuickAdd('call the printer tmrw 5pm #business !1', NOW);
    expect(r.title).toBe('call the printer');
    expect(r.due).toBe('2026-12-12T17:00');
    expect(r.area).toBe('Business');
    expect(r.priority).toBe('P1');
  });

  it('handles school area and P3 priority', () => {
    const r = parseQuickAdd('finish lab report tomorrow #school !3', NOW);
    expect(r.title).toBe('finish lab report');
    expect(r.due).toBe('2026-12-12T09:00');
    expect(r.area).toBe('School');
    expect(r.priority).toBe('P3');
  });

  it('parses an explicit date and time', () => {
    const r = parseQuickAdd('review contracts on 20 December at 4pm', NOW);
    expect(r.due).toBe('2026-12-20T16:00');
    expect(r.area).toBeNull();
    expect(r.priority).toBeNull();
  });

  it('returns nulls when there is no area, priority or date', () => {
    const r = parseQuickAdd('buy milk', NOW);
    expect(r.title).toBe('buy milk');
    expect(r.due).toBeNull();
    expect(r.area).toBeNull();
    expect(r.priority).toBeNull();
  });

  it('is case-insensitive for area', () => {
    const r = parseQuickAdd('email prof #Life', NOW);
    expect(r.area).toBe('Life');
    expect(r.title).toBe('email prof');
  });
});

describe('formatDateTime', () => {
  it('pads month, day, hour and minute', () => {
    expect(formatDateTime(new Date(2026, 0, 5, 7, 3))).toBe('2026-01-05T07:03');
  });
});
