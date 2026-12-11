import type { SlateConfig } from './config';
import type { SignalDay } from './formats/signal';

/** Time math for the SIGNAL gate and nag ladder (SPEC §7). Pure: the clock is always passed in. */

function parts(date: Date, timeZone: string) {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]));
  const hour = p.hour === '24' ? '00' : p.hour;
  return { date: `${p.year}-${p.month}-${p.day}`, hhmm: `${hour}:${p.minute}` };
}

export function localDate(now: Date, timeZone: string): string {
  return parts(now, timeZone).date;
}

export function localTime(now: Date, timeZone: string): string {
  return parts(now, timeZone).hhmm;
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + n));
  return dt.toISOString().slice(0, 10);
}

export function toMin(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export function inRange(hhmm: string, [start, end]: [string, string]): boolean {
  const t = toMin(hhmm);
  const s = toMin(start);
  const e = toMin(end);
  if (s === e) return false;
  return s < e ? t >= s && t < e : t >= s || t < e;
}

/** The SIGNAL day a moment belongs to: before day_start it is still yesterday. */
export function signalDate(now: Date, cfg: SlateConfig): string {
  const { date, hhmm } = parts(now, cfg.time_zone);
  return toMin(hhmm) < toMin(cfg.signal.day_start) ? addDays(date, -1) : date;
}

/** ISO timestamp with the zone's offset, e.g. 2026-12-11T08:42:10+05:00. */
export function isoLocal(now: Date, timeZone: string): string {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'longOffset',
  });
  const p = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, x.value]));
  const off = (p.timeZoneName ?? 'GMT').replace('GMT', '') || '+00:00';
  const hour = p.hour === '24' ? '00' : p.hour;
  return `${p.year}-${p.month}-${p.day}T${hour}:${p.minute}:${p.second}${off}`;
}

export function isQuiet(now: Date, cfg: SlateConfig): boolean {
  return inRange(localTime(now, cfg.time_zone), cfg.signal.quiet_hours);
}

export function needsGate(day: SignalDay | null): boolean {
  return !day || (day.items.length === 0 && day.status !== 'skipped');
}

export interface Nag {
  level: 1 | 2 | 3;
  message: string;
  itemId: string | null;
}

const LINES = ['{S} still open: {T}', '{S}: {T}. Still waiting.', 'Open — {S}: {T}', "{S} hasn't moved: {T}"];

function left(nowHHMM: string, endHHMM: string): string {
  const mins = Math.max(0, toMin(endHHMM) - toMin(nowHHMM));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h ? `${h}h ${m}m left` : `${m}m left`;
}

export interface NagInput {
  now: Date;
  cfg: SlateConfig;
  day: SignalDay | null;
  lastNagAt: number | null;
  snoozedUntil?: number | null;
  /** Rotation counter for wording. */
  seq?: number;
}

/** Should a nag fire right now? Returns null when not. */
export function nagDue({ now, cfg, day, lastNagAt, snoozedUntil, seq = 0 }: NagInput): Nag | null {
  if (isQuiet(now, cfg)) return null;
  if (snoozedUntil && now.getTime() < snoozedUntil) return null;
  const hhmm = localTime(now, cfg.time_zone);
  const since = lastNagAt === null ? Infinity : (now.getTime() - lastNagAt) / 60_000;
  if (toMin(hhmm) >= toMin(cfg.signal.day_end) || toMin(hhmm) < toMin(cfg.signal.day_start)) return null;

  if (needsGate(day)) {
    if (since < cfg.signal.gate_unset_nag_every_min) return null;
    return { level: 1, message: 'SIGNAL not set. Name three things that move the needle today.', itemId: null };
  }
  if (!day || day.status !== 'open') return null;
  const open = day.items.findIndex((i) => !i.done);
  if (open < 0) return null;
  const step = cfg.signal.ladder.find((s) => toMin(hhmm) < toMin(s.until));
  if (!step || since < step.every_min) return null;
  const item = day.items[open]!;
  const line = LINES[seq % LINES.length]!.replace('{S}', `S${open + 1}`).replace('{T}', item.text);
  return { level: step.level, message: `${line} · ${left(hhmm, cfg.signal.day_end)}`, itemId: item.id };
}

/** The "close the day" sheet opens at day_end - 60 min. */
export function closeDayDue(now: Date, cfg: SlateConfig): boolean {
  const t = toMin(localTime(now, cfg.time_zone));
  const end = toMin(cfg.signal.day_end);
  return t >= end - 60 && t < end;
}
