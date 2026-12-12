import { addDays, isListFile, parseList, type Row } from '@slate/core';
import { chatValidated, z } from '@slate/core/ai';

/**
 * Morning SIGNAL suggestions (SPEC §8.2 feature 2): overdue and due-soon tasks and deadlines,
 * plus stalled business rows whose date columns have passed. The model only ranks and words
 * candidates; the gate still needs all three SIGNAL items from the owner. Cached once per day.
 */

export interface TodayParts {
  today: string; // YYYY-MM-DD
  now: string; // HH:MM
  weekday: string; // e.g. "Saturday"
  timeZone: string;
}

const DUE_WITHIN_DAYS = 2;

function cell(row: Row, key: string): string {
  return (row[key] ?? '').trim();
}

function dateOf(value: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  return match?.[1] ?? '';
}

function isDone(value: string): boolean {
  return /^(done|submitted|graded|cancelled|canceled|archived|closed|complete[d]?)$/i.test(value.trim());
}

function titleOf(row: Row): string {
  return cell(row, 'title') || cell(row, 'name') || 'Untitled';
}

interface OpenItem {
  path: string;
  id: string;
  title: string;
  due: string;
}

function isTaskOrDeadline(path: string): boolean {
  return path.startsWith('tasks/') || path === 'school/deadlines.md';
}

function isBusiness(path: string): boolean {
  return path === 'business/clients.md' || path === 'business/engagements.md';
}

/** Open (not done) tasks and deadlines that are overdue or due within two days. */
export function collectOpen(items: Record<string, string | null>, today: string): OpenItem[] {
  const soon = addDays(today, DUE_WITHIN_DAYS);
  const out: OpenItem[] = [];
  for (const [path, text] of Object.entries(items).sort(([a], [b]) => a.localeCompare(b))) {
    if (!text || !isTaskOrDeadline(path) || !isListFile(text)) continue;
    let doc;
    try {
      doc = parseList(text);
    } catch {
      continue;
    }
    for (const row of doc.rows) {
      const status = cell(row, 'status') || cell(row, 'stage');
      if (isDone(status)) continue;
      const due = cell(row, 'due');
      const date = dateOf(due);
      if (date === '' || date > soon) continue;
      out.push({ path, id: row.id, title: titleOf(row), due });
    }
  }
  return out.sort((a, b) => (a.due !== b.due ? (a.due < b.due ? -1 : 1) : a.title.localeCompare(b.title)));
}

export interface StalledItem {
  path: string;
  id: string;
  title: string;
  /** Past date columns, e.g. "Next step 2026-12-01". */
  past: string[];
}

/** Business rows with at least one date-type column in the past. */
export function collectStalled(items: Record<string, string | null>, today: string): StalledItem[] {
  const out: StalledItem[] = [];
  for (const [path, text] of Object.entries(items).sort(([a], [b]) => a.localeCompare(b))) {
    if (!text || !isBusiness(path) || !isListFile(text)) continue;
    let doc;
    try {
      doc = parseList(text);
    } catch {
      continue;
    }
    for (const row of doc.rows) {
      if (isDone(cell(row, 'stage') || cell(row, 'status'))) continue;
      const past: string[] = [];
      for (const column of doc.schema.columns) {
        if (column.type !== 'date' && column.type !== 'datetime') continue;
        const date = dateOf(cell(row, column.key));
        if (date === '' || date >= today) continue;
        past.push(`${column.label || column.key} ${date}`);
      }
      if (past.length) out.push({ path, id: row.id, title: titleOf(row), past });
    }
  }
  return out;
}

/** Compact text for the suggestion prompt. */
export function buildSuggestContext(items: Record<string, string | null>, today: TodayParts): string {
  const open = collectOpen(items, today.today);
  const stalled = collectStalled(items, today.today);
  const parts: string[] = [`Today: ${today.weekday} ${today.today}, ${today.now}, time zone ${today.timeZone}.`];

  parts.push('', '## Open tasks and deadlines (overdue or due within 2 days)');
  if (open.length) {
    for (const item of open) parts.push(`- ${item.path} id=${item.id} | ${item.title} | due ${item.due}`);
  } else {
    parts.push('(none)');
  }

  parts.push('', '## Stalled business (a date column is in the past)');
  if (stalled.length) {
    for (const item of stalled) parts.push(`- ${item.path} id=${item.id} | ${item.title} | ${item.past.join('; ')}`);
  } else {
    parts.push('(none)');
  }

  return parts.join('\n');
}

function itemCount(context: string): number {
  return (context.match(/^- /gm) ?? []).length;
}

export const SUGGEST_SYSTEM = `You pick up to six candidate SIGNAL items for a person's day. A SIGNAL is one concrete thing that moves the needle.

- Use only the items in the message: overdue or due-soon tasks and deadlines, and stalled clients or engagements.
- Rank by urgency: overdue first, then due soonest; include stalled work that has gone quiet.
- Each candidate is a short imperative line (max 120 characters) the person could use as a SIGNAL, with a one-line reason (max 200 characters).
- No duplicates. Never invent items. Write in English.

Reply with JSON only, shaped {"candidates":[{"text":"...","why":"..."}]} with 1 to 6 candidates.`;

export interface Candidate {
  text: string;
  why: string;
}

const MAX_CANDIDATES = 6;

export const CandidateSchema = z.object({
  text: z.string().min(1).max(120),
  why: z.string().max(200),
});

export const SuggestResponse = z.object({
  candidates: z.array(CandidateSchema).min(1).max(MAX_CANDIDATES),
});

const Cached = z.array(CandidateSchema);

const CACHE_PREFIX = 'slate.suggest.';

function readCache(key: string): Candidate[] | null {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return null;
    const parsed = Cached.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function writeCache(key: string, candidates: Candidate[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(candidates));
  } catch {
    // Storage full or unavailable: the next call just asks again.
  }
}

export interface SuggestOptions {
  signal?: AbortSignal;
  /** Ignore today's cache and ask again. */
  refresh?: boolean;
}

/** Ranked SIGNAL candidates, cached per local date (one AI call per day at most). */
export async function suggestSignals(opts: SuggestOptions = {}): Promise<Candidate[]> {
  const { loadAiSettings, readLists, requireAiKey, todayParts } = await import('./engine');
  const key = requireAiKey();
  const today = todayParts();
  const cacheKey = CACHE_PREFIX + today.today;

  if (!opts.refresh) {
    const cached = readCache(cacheKey);
    if (cached !== null) return cached;
  }

  const items = await readLists();
  const context = buildSuggestContext(items, today);
  if (itemCount(context) === 0) {
    writeCache(cacheKey, []);
    return [];
  }

  const res = await chatValidated(SuggestResponse, {
    settings: loadAiSettings(),
    key,
    tier: 'fast',
    messages: [
      { role: 'system', content: SUGGEST_SYSTEM },
      { role: 'user', content: context },
    ],
    signal: opts.signal,
  });
  const candidates = res.data.candidates;
  writeCache(cacheKey, candidates);
  return candidates;
}
