import { setRefreshMode, sound, type RefreshMode } from '@slate/ui';
import { create } from 'zustand';

/** Per-device preferences (SPEC §6.5–6.6), kept in localStorage and applied to the audio/flash engines. */
export interface Prefs {
  volume: number; // 0..1
  muted: boolean;
  refresh: RefreshMode;
}

const KEY = 'slate.prefs';
const DEFAULTS: Prefs = { volume: 0.5, muted: false, refresh: 'full' };

function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const value = JSON.parse(raw) as Partial<Prefs>;
      const volume = typeof value.volume === 'number' && Number.isFinite(value.volume) ? value.volume : DEFAULTS.volume;
      return {
        volume: Math.min(1, Math.max(0, volume)),
        muted: value.muted === true,
        refresh: value.refresh === 'partial' || value.refresh === 'off' ? value.refresh : 'full',
      };
    }
  } catch {
    /* ignore corrupt storage */
  }
  return { ...DEFAULTS };
}

function save(p: Prefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* ignore quota/private-mode failures */
  }
}

function apply(p: Prefs): void {
  sound.setVolume(p.volume);
  sound.setMuted(p.muted);
  setRefreshMode(p.refresh);
}

/** Read the stored preferences and apply them to sound/flash. Safe to call more than once. */
export function applyPrefs(): Prefs {
  const p = loadPrefs();
  apply(p);
  return p;
}

interface PrefsState extends Prefs {
  setVolume(volume: number): void;
  setMuted(muted: boolean): void;
  setRefresh(refresh: RefreshMode): void;
}

const initial: Prefs = typeof window === 'undefined' ? { ...DEFAULTS } : applyPrefs();

export const usePrefs = create<PrefsState>((set, get) => {
  const update = (patch: Partial<Prefs>): void => {
    const current = get();
    const next: Prefs = {
      volume: patch.volume ?? current.volume,
      muted: patch.muted ?? current.muted,
      refresh: patch.refresh ?? current.refresh,
    };
    save(next);
    apply(next);
    set(patch);
  };

  return {
    ...initial,
    setVolume: (volume) =>
      update({ volume: Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : DEFAULTS.volume }),
    setMuted: (muted) => update({ muted }),
    setRefresh: (refresh) => update({ refresh }),
  };
});
