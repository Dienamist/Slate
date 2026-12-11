/**
 * SIGNAL day file (SPEC §4.2): `signal/YYYY/YYYY-MM-DD.md`.
 *
 * ---
 * date: 2026-12-11
 * set_at: 2026-12-11T08:42:10+05:00
 * set_on: ipad
 * status: open
 * skip_reason: null
 * ---
 * # SIGNAL — Thu 11 Dec 2026
 *
 * - [ ] **S1** Send the proposal  <!-- id:s1 done_at: -->
 * - [x] **S2** Lab report  <!-- id:s2 done_at:2026-12-11T14:05:00+05:00 proof:"submitted on portal" -->
 */
export type SignalStatus = 'open' | 'done' | 'skipped';

export interface SignalItem {
  id: string;
  text: string;
  done: boolean;
  doneAt: string | null;
  proof: string | null;
}

export interface SignalDay {
  date: string; // YYYY-MM-DD
  setAt: string | null;
  setOn: string | null;
  status: SignalStatus;
  skipReason: string | null;
  items: SignalItem[];
}

export function signalPath(date: string): string {
  return `signal/${date.slice(0, 4)}/${date}.md`;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function signalHeading(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1));
  return `# SIGNAL — ${DAYS[dt.getUTCDay()]} ${dt.getUTCDate()} ${MONTHS[dt.getUTCMonth()]} ${dt.getUTCFullYear()}`;
}

function fmValue(v: string | null): string {
  if (v === null) return 'null';
  return /^[A-Za-z0-9_.:+-]+$/.test(v) && !/^(null|true|false|~)$/i.test(v) ? v : JSON.stringify(v);
}

function readFmValue(raw: string): string | null {
  const v = raw.replace(/\s+#.*$/, '').trim();
  if (v === '' || v === 'null' || v === '~') return null;
  if (v.startsWith('"')) {
    try {
      return JSON.parse(v) as string;
    } catch {
      return v.slice(1, -1);
    }
  }
  if (v.startsWith("'") && v.endsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  return v;
}

const ITEM = /^- \[( |x|X)\] (?:\*\*S\d+\*\* )?(.*?)\s*<!--(.*?)-->\s*$/;
const ITEM_NO_META = /^- \[( |x|X)\] (?:\*\*S\d+\*\* )?(.*?)\s*$/;

function parseMeta(meta: string): { id: string | null; doneAt: string | null; proof: string | null } {
  const id = /\bid:(\S+)/.exec(meta)?.[1] ?? null;
  const doneAt = /\bdone_at:(\S*)/.exec(meta)?.[1] || null;
  const proofRaw = /\bproof:("(?:[^"\\]|\\.)*")/.exec(meta)?.[1];
  let proof: string | null = null;
  if (proofRaw) {
    try {
      proof = JSON.parse(proofRaw) as string;
    } catch {
      proof = proofRaw.slice(1, -1);
    }
  }
  return { id, doneAt, proof };
}

export function parseSignal(text: string, fallbackDate = ''): SignalDay {
  const day: SignalDay = { date: fallbackDate, setAt: null, setOn: null, status: 'open', skipReason: null, items: [] };
  const lines = text.split(/\r?\n/);
  let i = 0;
  if (lines[0] === '---') {
    for (i = 1; i < lines.length && lines[i] !== '---'; i++) {
      const m = /^([a-z_]+):\s*(.*)$/.exec(lines[i] ?? '');
      if (!m) continue;
      const v = readFmValue(m[2] ?? '');
      if (m[1] === 'date' && v) day.date = v;
      else if (m[1] === 'set_at') day.setAt = v;
      else if (m[1] === 'set_on') day.setOn = v;
      else if (m[1] === 'status' && (v === 'open' || v === 'done' || v === 'skipped')) day.status = v;
      else if (m[1] === 'skip_reason') day.skipReason = v;
    }
    i++;
  }
  const used = new Set<string>();
  for (; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const m = ITEM.exec(line) ?? ITEM_NO_META.exec(line);
    if (!m) continue;
    const meta = m[3] !== undefined ? parseMeta(m[3]) : { id: null, doneAt: null, proof: null };
    let id = meta.id ?? `s${day.items.length + 1}`;
    while (used.has(id)) id = `${id}x`;
    used.add(id);
    const done = m[1] !== ' ';
    day.items.push({ id, text: (m[2] ?? '').trim(), done, doneAt: done ? meta.doneAt : null, proof: meta.proof });
  }
  return day;
}

export function serializeSignal(day: SignalDay): string {
  const fm = [
    '---',
    `date: ${day.date}`,
    `set_at: ${fmValue(day.setAt)}`,
    `set_on: ${fmValue(day.setOn)}`,
    `status: ${day.status}`,
    `skip_reason: ${fmValue(day.skipReason)}`,
    '---',
    signalHeading(day.date),
    '',
  ];
  const items = day.items.map((it, n) => {
    const text = it.text.replace(/\r?\n/g, ' ').replace(/<!--|-->/g, '');
    const meta = [`id:${it.id}`, `done_at:${it.done && it.doneAt ? it.doneAt : ''}`];
    if (it.proof) meta.push(`proof:${JSON.stringify(it.proof)}`);
    return `- [${it.done ? 'x' : ' '}] **S${n + 1}** ${text}  <!-- ${meta.join(' ')} -->`;
  });
  return `${[...fm, ...items].join('\n')}\n`;
}

/** Derived status: all items done → done; a skip stays a skip; otherwise open. */
export function deriveStatus(day: SignalDay): SignalStatus {
  if (day.items.length > 0 && day.items.every((i) => i.done)) return 'done';
  if (day.status === 'skipped') return 'skipped';
  return 'open';
}

export function newSignalDay(date: string, texts: string[], setAt: string, setOn: string): SignalDay {
  return {
    date,
    setAt,
    setOn,
    status: 'open',
    skipReason: null,
    items: texts.map((text, i) => ({ id: `s${i + 1}`, text: text.trim(), done: false, doneAt: null, proof: null })),
  };
}

export function skipSignalDay(date: string, reason: string, setAt: string, setOn: string): SignalDay {
  return { date, setAt, setOn, status: 'skipped', skipReason: reason.trim(), items: [] };
}

/**
 * Merge (SPEC §4.4): each item merges independently; done beats open; text edits are
 * last-writer-wins (the side being pushed now is the later writer).
 */
export function mergeSignal(baseText: string, mineText: string, theirsText: string): { text: string; conflict: false } {
  const base = baseText ? parseSignal(baseText) : null;
  const mine = parseSignal(mineText);
  const theirs = parseSignal(theirsText);
  // Both devices set the day independently while offline: the first one pushed stands.
  if (!base || base.items.length === 0) {
    if (theirs.items.length > 0 || theirs.status === 'skipped') return { text: serializeSignal({ ...theirs, status: deriveStatus(theirs) }), conflict: false };
    return { text: serializeSignal({ ...mine, status: deriveStatus(mine) }), conflict: false };
  }
  const baseById = new Map(base.items.map((i) => [i.id, i]));
  const mineById = new Map(mine.items.map((i) => [i.id, i]));
  const items = theirs.items.map((t) => {
    const m = mineById.get(t.id);
    if (!m) return t;
    const b = baseById.get(t.id);
    const text = b && m.text !== b.text ? m.text : t.text;
    const done = m.done || t.done;
    const doneAt = done ? (t.done ? t.doneAt : m.doneAt) : null;
    const proof = (b && m.proof !== b.proof ? m.proof : t.proof) ?? (m.proof || t.proof);
    return { id: t.id, text, done, doneAt, proof };
  });
  for (const m of mine.items) if (!theirs.items.some((t) => t.id === m.id) && !baseById.has(m.id)) items.push(m);
  const status: SignalStatus = mine.status === 'skipped' && base.status !== 'skipped' ? 'skipped' : theirs.status;
  const out: SignalDay = {
    ...theirs,
    items,
    status,
    skipReason: status === 'skipped' ? (theirs.skipReason ?? mine.skipReason) : theirs.skipReason,
  };
  out.status = deriveStatus(out);
  return { text: serializeSignal(out), conflict: false };
}
