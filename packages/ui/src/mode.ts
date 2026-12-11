/** Display modes (SPEC §6.1/§6.3). Persisted per device in localStorage. */
export type Mode = 'paper' | 'night';
export interface Appearance {
  mode: Mode;
  mono: boolean;
}

const KEY = 'slate.appearance';

export function loadAppearance(): Appearance {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const v = JSON.parse(raw) as Partial<Appearance>;
      return { mode: v.mode === 'night' ? 'night' : 'paper', mono: v.mono === true };
    }
  } catch {
    /* ignore corrupt storage */
  }
  return { mode: 'paper', mono: false };
}

export function applyAppearance(a: Appearance, root: HTMLElement = document.documentElement): void {
  root.dataset.mode = a.mode;
  root.dataset.mono = String(a.mono);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', getComputedStyle(root).getPropertyValue('--paper').trim() || '#e9e7e1');
}

export function saveAppearance(a: Appearance): void {
  localStorage.setItem(KEY, JSON.stringify(a));
  applyAppearance(a);
}
