import { describe, expect, it } from 'vitest';
import { contrast, DEFAULT_THEME, THEMES, themeById } from './themes';

describe('themes', () => {
  it('has unique ids', () => {
    const ids = THEMES.map((theme) => theme.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('defaults to paper and falls back to paper for unknown ids', () => {
    expect(DEFAULT_THEME).toBe('paper');
    expect(themeById('does-not-exist').id).toBe('paper');
  });

  for (const theme of THEMES) {
    it(`${theme.id}: ink has AAA contrast and ink-2 has AA contrast on paper`, () => {
      expect(contrast(theme.ink, theme.paper)).toBeGreaterThanOrEqual(7);
      expect(contrast(theme.ink2, theme.paper)).toBeGreaterThanOrEqual(4.5);
    });
  }

  it('contrast computes a known ratio', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
  });
});
