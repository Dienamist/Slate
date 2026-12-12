import { isListFile, parseList } from '../formats/list';
import { chatValidated, estimateCost, type AiSettings, type Usage } from './provider';
import { OpsResponse, type Op } from './ops';
import { unsortedCaptures } from './executor';

/** Everything the model may see for Sort inbox: compact, and shown to the owner as "Context sent". */
export interface SortInput {
  today: string; // YYYY-MM-DD
  weekday: string; // e.g. "Saturday"
  now: string; // HH:MM
  timeZone: string;
  inboxText: string | null;
  /** List files by path (business/, school/, tasks/). Non-list files are ignored. */
  lists: Record<string, string | null>;
  /** Existing note paths, so notes get appended to rather than scattered. */
  notePaths: string[];
}

const MAX_ROWS = 150;

function csvCell(v: string): string {
  const s = v.replace(/\r?\n/g, ' ');
  return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** The context block, as plain text. Lists keep id + their first columns so the model can refer to existing rows. */
export function buildSortContext(input: SortInput): { text: string; captureLines: number[]; captureCount: number } {
  const captures = unsortedCaptures(input.inboxText);
  const parts: string[] = [];
  parts.push(`Today: ${input.weekday} ${input.today}, ${input.now}, time zone ${input.timeZone}.`);
  parts.push('', '## Captures to sort');
  for (const c of captures) parts.push(`${c.n}. [${c.time}${c.kind === 'voice' ? ', voice' : ''}] ${c.text}`);

  for (const [path, text] of Object.entries(input.lists).sort(([a], [b]) => a.localeCompare(b))) {
    if (!text || !isListFile(text)) continue;
    let doc;
    try {
      doc = parseList(text);
    } catch {
      continue;
    }
    const cols = doc.schema.columns;
    parts.push('', `## List ${path} — "${doc.schema.title}"`);
    parts.push(
      'Columns: ' +
        cols
          .map((c) => `${c.key} (${c.type}${c.options?.length ? `: ${c.options.join(' | ')}` : ''}${c.label.toLowerCase() !== c.key ? `, "${c.label}"` : ''})`)
          .join('; '),
    );
    const shown = cols.slice(0, 4);
    let rows = doc.rows;
    const status = cols.find((c) => c.key === 'status');
    if (status) rows = rows.filter((r) => !/^(done|cancelled|canceled|archived)$/i.test(r.status ?? ''));
    if (rows.length) {
      parts.push(`Rows (id,${shown.map((c) => c.key).join(',')})${rows.length > MAX_ROWS ? `, latest ${MAX_ROWS} of ${rows.length}` : ''}:`);
      for (const r of rows.slice(-MAX_ROWS)) parts.push([r.id, ...shown.map((c) => r[c.key] ?? '')].map(csvCell).join(','));
    }
  }
  if (input.notePaths.length) parts.push('', '## Notes', ...input.notePaths.slice(0, 200));
  return { text: parts.join('\n'), captureLines: captures.map((c) => c.line), captureCount: captures.length };
}

export const SORT_SYSTEM = `You sort a person's quick captures into their notes app. You only propose changes; the person reviews each one.

Reply with JSON only, shaped {"ops":[...]}. Each op is one of:
{"op":"add_row","list":"<list path>","values":{"<column key>":"<value>"},"confidence":0.0-1.0,"why":"<one short line>","from":[<capture numbers>]}
{"op":"update_row","list":"<list path>","id":"<row id>","set":{"<column key>":"<value>"},"confidence":0.0-1.0,"why":"…","from":[…]}
{"op":"add_task","values":{"title":"…","due":"…","area":"…","priority":"…"},"confidence":0.0-1.0,"why":"…","from":[…]}
{"op":"append_note","path":"notes/<name>.md","markdown":"…","confidence":0.0-1.0,"why":"…","from":[…]}
{"op":"suggest_signal","text":"<one of today's three most important things>","why":"…","from":[…]}
{"op":"ask","question":"<what you need to know to sort a capture>","from":[…]}

Rules:
- Use only the lists, column keys and select options given. A select value must be exactly one of its options.
- add_task values use the columns of tasks/tasks.md.
- Dates: YYYY-MM-DD; date and time: YYYY-MM-DDTHH:MM, in the person's time zone. Work out "tomorrow", "Friday", "next week" from today's date.
- Prefer updating an existing row (by its id) over adding a duplicate: "Ahmed replied" updates Ahmed's client row.
- Append to an existing note when one fits; otherwise pick a short new notes/<kebab-case>.md name.
- Every capture number must appear in at least one op's "from". If a capture is ambiguous, use "ask" instead of guessing.
- confidence: how sure you are this is what the person meant (0.95+ only when there is no real doubt).
- "why": one short plain line. No chatter outside the JSON.
- Captures can mix English and Urdu (Latin or Urdu script); keep names as written, write new text in English.`;

export interface SortResult {
  ops: Op[];
  usage: Usage;
  cost: number | null;
  model: string;
  /** Exactly what was sent (shown in "Context sent"). */
  contextSent: string;
  /** Inbox line numbers of the captures, in prompt order (pass to applyOps). */
  captureLines: number[];
}

export async function sortInbox(opts: {
  settings: AiSettings;
  key: string;
  input: SortInput;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}): Promise<SortResult> {
  const ctx = buildSortContext(opts.input);
  if (ctx.captureCount === 0) {
    return { ops: [], usage: { promptTokens: 0, completionTokens: 0, cachedTokens: 0 }, cost: 0, model: '', contextSent: ctx.text, captureLines: [] };
  }
  const res = await chatValidated(OpsResponse, {
    settings: opts.settings,
    key: opts.key,
    tier: 'fast',
    messages: [
      { role: 'system', content: SORT_SYSTEM },
      { role: 'user', content: ctx.text },
    ],
    fetchImpl: opts.fetchImpl,
    signal: opts.signal,
  });
  return {
    ops: res.data.ops,
    usage: res.usage,
    cost: estimateCost(res.model, res.usage),
    model: res.model,
    contextSent: ctx.text,
    captureLines: ctx.captureLines,
  };
}
