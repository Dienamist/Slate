/** E-ink refresh effects (SPEC §6.5). All DOM access is guarded for SSR/tests. */

export type RefreshMode = 'full' | 'partial' | 'off';

let mode: RefreshMode = 'full';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function getRefreshMode(): RefreshMode {
  return prefersReducedMotion() ? 'off' : mode;
}

export function setRefreshMode(m: RefreshMode): void {
  mode = m;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function flashRegion(el: HTMLElement): void {
  if (getRefreshMode() === 'off') return;
  if (typeof window === 'undefined') return;
  el.classList.add('pk-flash');
  window.setTimeout(() => {
    el.classList.remove('pk-flash');
  }, 70);
}

export async function fullRefresh(): Promise<void> {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const effective = getRefreshMode();
  if (effective === 'off') return;
  if (!document.body) return;
  if (effective === 'partial') {
    flashRegion(document.body);
    return;
  }
  const overlay = document.createElement('div');
  overlay.className = 'pk-refresh-overlay';
  overlay.setAttribute('aria-hidden', 'true');
  overlay.style.background = 'var(--ink)';
  document.body.appendChild(overlay);
  try {
    await delay(60);
    overlay.style.background = 'var(--paper)';
    await delay(60);
  } finally {
    overlay.remove();
  }
}
