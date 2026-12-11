import { describe, expect, it } from 'vitest';
import { contrast, DEFAULT_THEME, parsePalette, THEMES, themeById } from './themes';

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

describe('parsePalette', () => {
  it('accepts a synced Omarchy palette and lower-cases hex', () => {
    const palette = parsePalette({
      source: 'omarchy',
      name: 'tokyo-night',
      dark: true,
      paper: '#1A1B26',
      ink: '#C0CAF5',
      ink2: '#A9B1D6',
      ink3: '#565F89',
      signal: '#F7768E',
    });
    expect(palette).toEqual({
      name: 'tokyo-night',
      dark: true,
      paper: '#1a1b26',
      ink: '#c0caf5',
      ink2: '#a9b1d6',
      ink3: '#565f89',
      signal: '#f7768e',
    });
  });

  it('accepts the old Paper seed and derives dark from its paper', () => {
    const palette = parsePalette({
      source: 'paper',
      paper: '#EBE7DE',
      ink: '#26241F',
      ink2: '#57534B',
      ink3: '#9C978C',
      signal: '#A8322A',
    });
    expect(palette).toMatchObject({ paper: '#ebe7de', dark: false });
    expect(palette?.name).toBeUndefined();
  });

  it('derives dark for a light palette without the field', () => {
    const palette = parsePalette({
      paper: '#ffffff',
      ink: '#000000',
      ink2: '#555555',
      ink3: '#999999',
      signal: '#ff0000',
    });
    expect(palette?.dark).toBe(false);
  });

  it('rejects a missing colour key', () => {
    expect(
      parsePalette({ paper: '#1a1b26', ink: '#c0caf5', ink2: '#a9b1d6', ink3: '#565f89', dark: true }),
    ).toBeNull();
  });

  it('rejects CSS injection', () => {
    expect(
      parsePalette({
        paper: 'red; background:url(x)',
        ink: '#c0caf5',
        ink2: '#a9b1d6',
        ink3: '#565f89',
        signal: '#f7768e',
      }),
    ).toBeNull();
  });

  it('rejects 3-digit hex', () => {
    expect(
      parsePalette({ paper: '#fff', ink: '#000', ink2: '#555', ink3: '#999', signal: '#f00' }),
    ).toBeNull();
  });
});
