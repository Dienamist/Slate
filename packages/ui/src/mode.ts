import { DEFAULT_THEME, themeById } from './themes';

/** Appearance API (SPEC §6.2/§6.3). Persisted per device in localStorage. */
export type FontPair = 'grotesk' | 'manrope' | 'plex';

export interface Appearance {
  theme: string;
  font: FontPair;
  mono: boolean;
}

const KEY = 'slate.appearance';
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
          theme: themeById(v.theme).id,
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

export function applyAppearance(a: Appearance, root: HTMLElement = document.documentElement): void {
  const theme = themeById(a.theme);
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
