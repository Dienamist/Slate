import { describe, expect, it } from 'vitest';
import { paletteFromThemeFile } from './omarchy-theme';

const THEME = {
  source: 'omarchy',
  name: 'tokyo-night',
  dark: true,
  paper: '#1A1B26',
  ink: '#C0CAF5',
  ink2: '#A9B1D6',
  ink3: '#565F89',
  signal: '#F7768E',
};

describe('paletteFromThemeFile', () => {
  it('reads a synced Omarchy theme and normalises hex', () => {
    expect(paletteFromThemeFile(JSON.stringify(THEME))).toEqual({
      name: 'tokyo-night',
      dark: true,
      paper: '#1a1b26',
      ink: '#c0caf5',
      ink2: '#a9b1d6',
      ink3: '#565f89',
      signal: '#f7768e',
    });
  });

  it('ignores the old Paper seed file', () => {
    const seed = {
      source: 'paper',
      paper: '#EBE7DE',
      ink: '#26241F',
      ink2: '#57534B',
      ink3: '#9C978C',
      signal: '#A8322A',
    };
    expect(paletteFromThemeFile(JSON.stringify(seed))).toBeNull();
  });

  it('ignores a file with no source', () => {
    expect(paletteFromThemeFile(JSON.stringify({ ...THEME, source: undefined }))).toBeNull();
  });

  it('returns null for null, empty or malformed content', () => {
    expect(paletteFromThemeFile(null)).toBeNull();
    expect(paletteFromThemeFile('')).toBeNull();
    expect(paletteFromThemeFile('{ not json')).toBeNull();
    expect(paletteFromThemeFile('null')).toBeNull();
  });

  it('rejects unsafe colour values', () => {
    expect(
      paletteFromThemeFile(JSON.stringify({ ...THEME, paper: 'red; background:url(x)' })),
    ).toBeNull();
    expect(paletteFromThemeFile(JSON.stringify({ ...THEME, ink: '#fff' }))).toBeNull();
  });
});
