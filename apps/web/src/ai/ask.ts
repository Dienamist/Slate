import { isListFile, parseList } from '@slate/core';
import { AiError, chatValidated, estimateCost, z, type Usage } from '@slate/core/ai';

/**
 * Ask (SPEC §8.2 feature 3): natural-language questions over the owner's notes and lists.
 * The whole visible context is built as compact text, sent to the strong model, and shown
 * back to the owner as "Context sent". Answers cite list rows and notes as sources.
 */

export interface TodayParts {
  today: string; // YYYY-MM-DD
  now: string; // HH:MM
  weekday: string; // e.g. "Saturday"
  timeZone: string;
}

export interface NoteInput {
  path: string;
  text: string;
}

const MAX_LIST_ROWS = 300;
const MAX_NOTES = 40;
const MAX_NOTE_CHARS = 1500;

function csvCell(value: string): string {
  const s = value.replace(/\r?\n/g, ' ');
  return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Compact, plain-text context: today's date, every list as CSV, then notes (both capped). */
export function buildAskContext(lists: Record<string, string | null>, notes: NoteInput[], today: TodayParts): string {
  const parts: string[] = [`Today: ${today.weekday} ${today.today}, ${today.now}, time zone ${today.timeZone}.`];

  for (const [path, text] of Object.entries(lists).sort(([a], [b]) => a.localeCompare(b))) {
    if (!text || !isListFile(text)) continue;
    let doc;
    try {
      doc = parseList(text);
    } catch {
      continue;
    }
    const keys = ['id', ...doc.schema.columns.map((c) => c.key), ...doc.extraKeys];
    parts.push('', `## List ${path} — "${doc.schema.title}"`);
    parts.push(keys.map(csvCell).join(','));
    for (const row of doc.rows.slice(0, MAX_LIST_ROWS)) {
      parts.push(keys.map((key) => csvCell(row[key] ?? '')).join(','));
    }
  }

  if (notes.length) parts.push('', '## Notes');
  for (const note of notes.slice(0, MAX_NOTES)) {
    parts.push('', `## Note ${note.path}`, note.text.slice(0, MAX_NOTE_CHARS));
  }

  return parts.join('\n');
}

const MAX_SOURCES = 20;

export const AskAnswer = z.object({
  answer: z.string().max(4000),
  sources: z
    .array(
      z.object({
        path: z.string(),
        id: z.string().optional(),
        quote: z.string().max(300).optional(),
      }),
    )
    .max(MAX_SOURCES),
});
export type AskAnswer = z.infer<typeof AskAnswer>;
export type AskSource = AskAnswer['sources'][number];

export const ASK_SYSTEM = `You answer questions about a person's own notes and lists. Use only the notes and lists in the message; never use outside knowledge and never guess.

- If the answer is not in the notes or lists, reply exactly "I can't find that in your notes" and give no sources.
- Cite every fact in "sources": for a list row use its list path and row id; for a note use its path. Add a short quote when it helps.
- Use today's date and time zone from the message for "today", "this week" and similar.
- Be short and plain. Answer in English.

Reply with JSON only, shaped {"answer":"...","sources":[{"path":"...","id":"...","quote":"..."}]}.`;

export interface AskResult {
  answer: string;
  sources: AskSource[];
  usage: Usage;
  cost: number | null;
  model: string;
  /** Exactly what was sent, shown in "Context sent". */
  contextSent: string;
}

/** Ask a question over the current lists and notes. The key never leaves this function. */
export async function ask(question: string, opts: { signal?: AbortSignal } = {}): Promise<AskResult> {
  const clean = question.trim();
  if (!clean) throw new AiError('Type a question first.', 'config');

  const [{ loadAiSettings, readLists, requireAiKey, todayParts }, { useSession }] = await Promise.all([
    import('./engine'),
    import('../data/session'),
  ]);
  const engine = useSession.getState().engine;
  if (!engine) throw new AiError('Slate is locked.', 'config');

  const today = todayParts();
  const [lists, notePaths] = await Promise.all([readLists(), engine.list('notes/')]);
  const notes: NoteInput[] = [];
  for (const path of notePaths.filter((p) => p.endsWith('.md')).slice(0, MAX_NOTES)) {
    const text = await engine.read(path);
    if (text !== null) notes.push({ path, text });
  }

  const contextSent = buildAskContext(lists, notes, today);
  const res = await chatValidated(AskAnswer, {
    settings: loadAiSettings(),
    key: requireAiKey(),
    tier: 'strong',
    messages: [
      { role: 'system', content: ASK_SYSTEM },
      { role: 'user', content: `${contextSent}\n\n## Question\n${clean}` },
    ],
    signal: opts.signal,
  });
  const data = res.data;

  return {
    answer: data.answer,
    sources: data.sources,
    usage: res.usage,
    cost: estimateCost(res.model, res.usage),
    model: res.model,
    contextSent,
  };
}
