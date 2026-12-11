/** Colour themes (SPEC §6.2/§6.3). Ids match Omarchy theme folder names. */
export interface Theme {
  id: string;
  name: string;
  dark: boolean;
  paper: string;
  ink: string;
  ink2: string;
  ink3: string;
  signal: string;
}

export const THEMES: Theme[] = [
  { id: 'paper', name: 'Paper', dark: false, paper: '#ebe7de', ink: '#26241f', ink2: '#57534b', ink3: '#9c978c', signal: '#a8322a' },
  { id: 'paper-night', name: 'Paper Night', dark: true, paper: '#1b1a18', ink: '#dcd7cc', ink2: '#a7a196', ink3: '#5a564f', signal: '#d0574d' },
  { id: 'tokyo-night', name: 'Tokyo Night', dark: true, paper: '#1a1b26', ink: '#c0caf5', ink2: '#a9b1d6', ink3: '#565f89', signal: '#f7768e' },
  { id: 'catppuccin', name: 'Catppuccin Mocha', dark: true, paper: '#1e1e2e', ink: '#cdd6f4', ink2: '#a6adc8', ink3: '#585b70', signal: '#f38ba8' },
  { id: 'catppuccin-latte', name: 'Catppuccin Latte', dark: false, paper: '#eff1f5', ink: '#4c4f69', ink2: '#696c82', ink3: '#9ca0b0', signal: '#d20f39' },
  { id: 'gruvbox', name: 'Gruvbox', dark: true, paper: '#282828', ink: '#ebdbb2', ink2: '#bdae93', ink3: '#665c54', signal: '#fb4934' },
  { id: 'nord', name: 'Nord', dark: true, paper: '#2e3440', ink: '#e5e9f0', ink2: '#b4bccb', ink3: '#4c566a', signal: '#bf616a' },
  { id: 'everforest', name: 'Everforest', dark: true, paper: '#2d353b', ink: '#d3c6aa', ink2: '#9da9a0', ink3: '#4f585e', signal: '#e67e80' },
  { id: 'kanagawa', name: 'Kanagawa', dark: true, paper: '#1f1f28', ink: '#dcd7ba', ink2: '#c8c093', ink3: '#54546d', signal: '#e82424' },
  { id: 'rose-pine', name: 'Rosé Pine', dark: true, paper: '#191724', ink: '#e0def4', ink2: '#908caa', ink3: '#524f67', signal: '#eb6f92' },
  { id: 'matte-black', name: 'Matte Black', dark: true, paper: '#121212', ink: '#bebebe', ink2: '#8a8a8d', ink3: '#3b3b3b', signal: '#d35f5f' },
  { id: 'flexoki-light', name: 'Flexoki Light', dark: false, paper: '#fffcf0', ink: '#100f0f', ink2: '#6f6e69', ink3: '#b7b5ac', signal: '#af3029' },
  { id: 'solarized-light', name: 'Solarized Light', dark: false, paper: '#fdf6e3', ink: '#073642', ink2: '#586e75', ink3: '#93a1a1', signal: '#dc322f' },
];

/** A palette synced from the Omarchy plugin (`.slate/theme.json`, SPEC §6.3). */
export interface Palette {
  paper: string;
  ink: string;
  ink2: string;
  ink3: string;
  signal: string;
  dark: boolean;
  name?: string;
}

export const DEFAULT_THEME = 'paper';

export function themeById(id: string): Theme {
  return THEMES.find((theme) => theme.id === id) ?? THEMES[0]!;
}

const HEX = /^#[0-9a-fA-F]{6}$/;

function normalizeHex(value: unknown): string | null {
  return typeof value === 'string' && HEX.test(value) ? value.toLowerCase() : null;
}

/**
 * Validate a synced theme file (or the old seed file) into a Palette.
 * Every colour must be `#rrggbb` — the values go straight into CSS, so anything
 * else (`red; background:url(x)`, 3-digit hex, non-strings) is rejected.
 */
export function parsePalette(json: unknown): Palette | null {
  if (typeof json !== 'object' || json === null) return null;
  const value = json as Record<string, unknown>;
  const paper = normalizeHex(value.paper);
  const ink = normalizeHex(value.ink);
  const ink2 = normalizeHex(value.ink2);
  const ink3 = normalizeHex(value.ink3);
  const signal = normalizeHex(value.signal);
  if (!paper || !ink || !ink2 || !ink3 || !signal) return null;
  const dark = typeof value.dark === 'boolean' ? value.dark : luminance(paper) < 0.4;
  const name = typeof value.name === 'string' && value.name.trim() ? value.name.trim() : undefined;
  return { paper, ink, ink2, ink3, signal, dark, name };
}

function channel(hex: string, index: number): number {
  const value = Number.parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255;
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  return 0.2126 * channel(hex, 0) + 0.7152 * channel(hex, 1) + 0.0722 * channel(hex, 2);
}

/** WCAG 2.x contrast ratio between two `#rrggbb` colours. */
export function contrast(a: string, b: string): number {
  const hi = Math.max(luminance(a), luminance(b));
  const lo = Math.min(luminance(a), luminance(b));
  return (hi + 0.05) / (lo + 0.05);
}
