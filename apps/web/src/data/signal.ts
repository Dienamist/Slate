import {
  addDays,
  DEFAULT_CONFIG,
  deriveStatus,
  isoLocal,
  nagDue,
  needsGate,
  newSignalDay,
  parseSignal,
  serializeSignal,
  signalDate,
  signalPath,
  skipSignalDay,
  type Nag,
  type SignalDay,
} from '@slate/core';
import { useEffect, useState } from 'react';
import { useFile } from './hooks';
import { useSession, writeFile } from './session';

/** SIGNAL state and actions (SPEC §7). Schedule math lives in @slate/core/schedule. */
export const cfg = DEFAULT_CONFIG;

function useNow(everyMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const t = setInterval(tick, everyMs);
    window.addEventListener('slate:snooze', tick);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(t);
      window.removeEventListener('slate:snooze', tick);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [everyMs]);
  return now;
}

export interface SignalState {
  date: string;
  day: SignalDay | null;
  yesterday: SignalDay | null;
  loading: boolean;
  gate: boolean;
}

export function useSignal(): SignalState {
  const now = useNow();
  const date = signalDate(now, cfg);
  const today = useFile(signalPath(date));
  const prev = useFile(signalPath(addDays(date, -1)));
  const day = today.content ? parseSignal(today.content, date) : null;
  const yesterday = prev.content ? parseSignal(prev.content, addDays(date, -1)) : null;
  const snoozed = snoozedUntil(date) > now.getTime();
  return { date, day, yesterday, loading: today.loading, gate: !today.loading && needsGate(day) && !snoozed };
}

function device(): string {
  return useSession.getState().conn?.device ?? 'device';
}

export async function setSignals(date: string, texts: string[]): Promise<void> {
  const day = newSignalDay(date, texts, isoLocal(new Date(), cfg.time_zone), device());
  await writeFile(signalPath(date), serializeSignal(day));
}

export async function skipToday(date: string, reason: string): Promise<void> {
  await writeFile(signalPath(date), serializeSignal(skipSignalDay(date, reason, isoLocal(new Date(), cfg.time_zone), device())));
}

/** Toggle an item. Returns true when this completed all three. */
export async function toggleItem(day: SignalDay, id: string, proof?: string): Promise<boolean> {
  const next: SignalDay = {
    ...day,
    items: day.items.map((i) =>
      i.id === id
        ? i.done
          ? { ...i, done: false, doneAt: null, proof: null }
          : { ...i, done: true, doneAt: isoLocal(new Date(), cfg.time_zone), proof: proof?.trim() || null }
        : i,
    ),
  };
  next.status = deriveStatus(next);
  await writeFile(signalPath(day.date), serializeSignal(next));
  return next.status === 'done' && day.status !== 'done';
}

export async function editItemText(day: SignalDay, id: string, text: string): Promise<void> {
  const next = { ...day, items: day.items.map((i) => (i.id === id ? { ...i, text: text.trim() } : i)) };
  await writeFile(signalPath(day.date), serializeSignal(next));
}

// ── snooze (per device, max 2 a day, 10 min) ──────────────────────────────────
const SNOOZE_KEY = 'slate.snooze';
interface SnoozeState {
  date: string;
  count: number;
  until: number;
}
function readSnooze(): SnoozeState | null {
  try {
    return JSON.parse(localStorage.getItem(SNOOZE_KEY) ?? 'null') as SnoozeState | null;
  } catch {
    return null;
  }
}
export function snoozesLeft(date: string): number {
  const s = readSnooze();
  return s && s.date === date ? Math.max(0, 2 - s.count) : 2;
}
export function snoozedUntil(date: string): number {
  const s = readSnooze();
  return s && s.date === date ? s.until : 0;
}
export function snoozeGate(date: string): boolean {
  if (snoozesLeft(date) === 0) return false;
  const s = readSnooze();
  const count = s && s.date === date ? s.count + 1 : 1;
  localStorage.setItem(SNOOZE_KEY, JSON.stringify({ date, count, until: Date.now() + 10 * 60_000 }));
  window.dispatchEvent(new CustomEvent('slate:snooze'));
  return true;
}

// ── in-app nag loop (SPEC §7.2–7.3, local only until the relay exists) ───────
const NAG_KEY = 'slate.nag';
interface NagMemo {
  date: string;
  lastAt: number | null;
  seq: number;
  ackUntil: number | null;
}
function readNag(date: string): NagMemo {
  try {
    const v = JSON.parse(localStorage.getItem(NAG_KEY) ?? 'null') as NagMemo | null;
    if (v && v.date === date) return v;
  } catch {
    /* ignore */
  }
  return { date, lastAt: null, seq: 0, ackUntil: null };
}

/** Returns the active nag (if any) and an acknowledge action ("On it" = 15 min snooze). */
export function useNag(state: SignalState): { nag: Nag | null; ack(): void } {
  const now = useNow(30_000);
  const [nag, setNag] = useState<Nag | null>(null);
  const { date, day, loading } = state;
  useEffect(() => {
    if (loading) return;
    const memo = readNag(date);
    const due = nagDue({ now, cfg, day, lastNagAt: memo.lastAt, snoozedUntil: memo.ackUntil, seq: memo.seq });
    if (!due) {
      // Drop a showing nag once what it was about is resolved.
      setNag((prev) => {
        if (!prev) return prev;
        if (prev.itemId === null) return needsGate(day) ? prev : null;
        const item = day?.items.find((i) => i.id === prev.itemId);
        return !day || day.status !== 'open' || !item || item.done ? null : prev;
      });
      return;
    }
    localStorage.setItem(NAG_KEY, JSON.stringify({ ...memo, lastAt: now.getTime(), seq: memo.seq + 1 }));
    setNag(due);
    if (due.level >= 2 && 'setAppBadge' in navigator) {
      const open = day?.items.filter((i) => !i.done).length ?? 3;
      void (navigator as Navigator & { setAppBadge(n: number): Promise<void> }).setAppBadge(open).catch(() => undefined);
    }
    if (document.visibilityState === 'hidden' && 'Notification' in window && Notification.permission === 'granted') {
      new Notification('SIGNAL', { body: due.message, tag: 'slate-nag' });
    }
  }, [now, date, day, loading]);
  return {
    nag,
    ack() {
      const memo = readNag(date);
      localStorage.setItem(NAG_KEY, JSON.stringify({ ...memo, ackUntil: Date.now() + 15 * 60_000 }));
      setNag(null);
    },
  };
}

export function clearBadge(): void {
  if ('clearAppBadge' in navigator) void (navigator as Navigator & { clearAppBadge(): Promise<void> }).clearAppBadge().catch(() => undefined);
}
