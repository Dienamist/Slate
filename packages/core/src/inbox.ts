/** Inbox capture format (SPEC §4.2): `- 09:14 [text] [ipad] raw text…`, one file per day. */
export type CaptureKind = 'text' | 'voice';

export interface Capture {
  time: string; // HH:MM
  kind: CaptureKind;
  device: string;
  text: string;
  sorted: boolean;
  line: number; // 0-based line index in the file
}

export const SORTED_MARK = '→ sorted';
const LINE = /^- (\d{2}:\d{2}) \[(text|voice)\] \[([a-z0-9-]+)\] (.*)$/;

export function inboxPath(date: string): string {
  return `inbox/${date}.md`;
}

/** Captures are single-line: newlines become " / " so the file stays one capture per line. */
export function appendCapture(file: string | null, c: { time: string; kind: CaptureKind; device: string; text: string }): string {
  const text = c.text.trim().replace(/\r?\n+/g, ' / ');
  if (!text) return file ?? '';
  const line = `- ${c.time} [${c.kind}] [${c.device}] ${text}`;
  const base = file ?? '';
  return base === '' ? `${line}\n` : `${base.endsWith('\n') ? base : `${base}\n`}${line}\n`;
}

export function parseInbox(file: string): Capture[] {
  const out: Capture[] = [];
  file.split('\n').forEach((raw, i) => {
    const m = LINE.exec(raw);
    if (!m) return;
    let text = m[4] ?? '';
    const sorted = text.endsWith(SORTED_MARK);
    if (sorted) text = text.slice(0, -SORTED_MARK.length).trimEnd();
    out.push({ time: m[1] ?? '', kind: m[2] as CaptureKind, device: m[3] ?? '', text, sorted, line: i });
  });
  return out;
}

export function markSorted(file: string, lines: number[]): string {
  const set = new Set(lines);
  return file
    .split('\n')
    .map((l, i) => (set.has(i) && LINE.test(l) && !l.endsWith(SORTED_MARK) ? `${l} ${SORTED_MARK}` : l))
    .join('\n');
}
