import { useSyncExternalStore } from 'react';

/** Tiny path router that respects the deploy base (e.g. /Slate/). */
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

function current(): string {
  const p = window.location.pathname;
  const rel = p.startsWith(BASE) ? p.slice(BASE.length) : p;
  return rel === '' ? '/' : rel;
}

const listeners = new Set<() => void>();
window.addEventListener('popstate', () => listeners.forEach((l) => l()));

export function navigate(path: string): void {
  if (path === current()) return;
  window.history.pushState(null, '', BASE + path);
  listeners.forEach((l) => l());
}

export function useRoute(): string {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    current,
  );
}
