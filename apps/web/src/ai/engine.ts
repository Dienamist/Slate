import { inboxPath, localDate, localTime } from '@slate/core';
import {
  AiError,
  applyOps,
  DEFAULT_AI_SETTINGS,
  sortInbox,
  type AiSettings,
  type FileAccess,
  type Op,
  type OpResult,
  type SortResult,
} from '@slate/core/ai';
import { cfg } from '../data/signal';
import { getSecret } from '../data/secrets';
import { updateFile, useSession } from '../data/session';

/**
 * App-side glue for the AI (lead-owned): settings, the key, the files the AI may read,
 * and applying accepted ops through the sync engine (one push, like any other edit).
 */
const SETTINGS_KEY = 'slate.ai';

export function loadAiSettings(): AiSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null') as Partial<AiSettings> | null;
    return { ...DEFAULT_AI_SETTINGS, ...(raw ?? {}) };
  } catch {
    return { ...DEFAULT_AI_SETTINGS };
  }
}

export function saveAiSettings(next: AiSettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
}

/** The AI key, or a plain-English AiError the UI can show. */
export function requireAiKey(): string {
  const key = getSecret('ai');
  if (!key) throw new AiError('Add an AI key in Settings → AI first.', 'key');
  return key;
}

function engineOrThrow() {
  const engine = useSession.getState().engine;
  if (!engine) throw new AiError('Slate is locked.', 'config');
  return engine;
}

export const engineFiles: FileAccess = {
  read: (path) => engineOrThrow().read(path),
  update: (path, fn) => updateFile(path, fn),
};

/** Every list the AI may use, by path. */
export async function readLists(): Promise<Record<string, string | null>> {
  const engine = engineOrThrow();
  const paths = (await Promise.all(['business/', 'school/', 'tasks/'].map((p) => engine.list(p)))).flat().filter((p) => p.endsWith('.md'));
  const out: Record<string, string | null> = {};
  for (const p of paths) out[p] = await engine.read(p);
  return out;
}

export function todayParts(now = new Date()): { today: string; now: string; weekday: string; timeZone: string } {
  const timeZone = cfg.time_zone;
  return {
    today: localDate(now, timeZone),
    now: localTime(now, timeZone),
    weekday: new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone }).format(now),
    timeZone,
  };
}

/** Sort today's unsorted captures. Never writes: returns proposals for review cards. */
export async function runSort(signal?: AbortSignal): Promise<SortResult & { inboxPath: string }> {
  const engine = engineOrThrow();
  const t = todayParts();
  const path = inboxPath(t.today);
  const [inboxText, lists, notePaths] = await Promise.all([engine.read(path), readLists(), engine.list('notes/')]);
  const res = await sortInbox({
    settings: loadAiSettings(),
    key: requireAiKey(),
    input: { ...t, inboxText, lists, notePaths: notePaths.filter((p) => p.endsWith('.md')) },
    signal,
  });
  return { ...res, inboxPath: path };
}

/** Apply the accepted (possibly edited) ops; captures they came from get marked sorted. */
export async function applyAccepted(ops: Op[], sort: { inboxPath: string; captureLines: number[] }): Promise<OpResult[]> {
  const results = await applyOps(ops, engineFiles, { path: sort.inboxPath, captureLines: sort.captureLines });
  void useSession.getState().engine?.sync().catch(() => undefined);
  return results;
}
