import { DEFAULT_THEME, parsePalette, themeById, type Palette, type Theme } from './themes';

/** Appearance API (SPEC §6.2/§6.3). Persisted per device in localStorage. */
export type FontPair = 'grotesk' | 'manrope' | 'plex';

export interface Appearance {
  theme: string;
  font: FontPair;
  mono: boolean;
}

const KEY = 'slate.appearance';
const OMARCHY_KEY = 'slate.omarchyPalette';
const FONTS: FontPair[] = ['grotesk', 'manrope', 'plex'];

function isFont(value: unknown): value is FontPair {
  return typeof value === 'string' && (FONTS as string[]).includes(value);
}

interface LegacyAppearance {
  mode?: string;
  theme?: string;
  font?: string;
  mono?: boolean;
}

export function loadAppearance(): Appearance {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const v = JSON.parse(raw) as LegacyAppearance;
      if (typeof v.theme === 'string') {
        return {
          theme: v.theme === 'omarchy' ? 'omarchy' : themeById(v.theme).id,
          font: isFont(v.font) ? v.font : 'grotesk',
          mono: v.mono === true,
        };
      }
      if (v.mode === 'night') {
        return { theme: 'paper-night', font: 'grotesk', mono: v.mono === true };
      }
      if (v.mode === 'paper') {
        return { theme: 'paper', font: 'grotesk', mono: v.mono === true };
      }
    }
  } catch {
    /* ignore corrupt storage */
  }
  return { theme: DEFAULT_THEME, font: 'grotesk', mono: false };
}

function paletteTheme(palette: Palette): Theme {
  return {
    id: 'omarchy',
    name: palette.name ?? 'Omarchy',
    dark: palette.dark,
    paper: palette.paper,
    ink: palette.ink,
    ink2: palette.ink2,
    ink3: palette.ink3,
    signal: palette.signal,
  };
}

function selectedTheme(id: string): Theme {
  if (id !== 'omarchy') return themeById(id);
  const palette = loadOmarchyPalette();
  return palette ? paletteTheme(palette) : themeById(DEFAULT_THEME);
}

export function loadOmarchyPalette(): Palette | null {
  try {
    const raw = localStorage.getItem(OMARCHY_KEY);
    return raw ? parsePalette(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function saveOmarchyPalette(palette: Palette): void {
  try {
    localStorage.setItem(OMARCHY_KEY, JSON.stringify(palette));
  } catch {
    /* ignore corrupt or unavailable storage */
  }
  const current = loadAppearance();
  if (current.theme === 'omarchy') applyAppearance(current);
}

export function applyAppearance(a: Appearance, root: HTMLElement = document.documentElement): void {
  const theme = selectedTheme(a.theme);
  root.style.setProperty('--paper', theme.paper);
  root.style.setProperty('--ink', theme.ink);
  root.style.setProperty('--ink-2', theme.ink2);
  root.style.setProperty('--ink-3', theme.ink3);
  root.style.setProperty('--signal', a.mono ? theme.ink : theme.signal);
  root.dataset.theme = theme.id;
  root.dataset.dark = theme.dark ? 'true' : 'false';
  root.style.colorScheme = theme.dark ? 'dark' : 'light';
  root.dataset.font = a.font;
  root.dataset.mono = String(a.mono);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme.paper);
}

export function saveAppearance(a: Appearance): void {
  localStorage.setItem(KEY, JSON.stringify(a));
  applyAppearance(a);
}
