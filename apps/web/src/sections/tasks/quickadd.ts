import * as chrono from 'chrono-node';

/**
 * Tasks quick-add parser (WP-07). Turns plain language into a Tasks row:
 * `call the printer tmrw 5pm #business !1` → title "call the printer",
 * due tomorrow 17:00, area Business, priority P1.
 */

export interface QuickAdd {
  title: string;
  due: string | null; // "YYYY-MM-DDTHH:MM" local
  area: string | null; // Business | School | Life
  priority: string | null; // P1 | P2 | P3
}

const AREAS: Record<string, string> = { business: 'Business', school: 'School', life: 'Life' };

export function formatDateTime(d: Date): string {
  const p = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function parseQuickAdd(input: string, now: Date = new Date()): QuickAdd {
  let text = input.trim();
  let area: string | null = null;
  let priority: string | null = null;

  text = text.replace(/(^|\s)!([1-3])(?=\s|$)/g, (m, sp, n) => {
    if (!priority) priority = `P${n}`;
    return sp;
  });

  text = text.replace(/(^|\s)#(business|school|life)(?=\s|$)/gi, (m, sp, a) => {
    if (!area) area = AREAS[(a as string).toLowerCase()] ?? null;
    return sp;
  });

  let due: string | null = null;
  const results = chrono.parse(text, now, { forwardDate: true });
  const first = results[0];
  if (first && first.start) {
    due = formatDateTime(first.start.date());
    const index = first.index ?? 0;
    const length = (first.text ?? '').length;
    text = (text.slice(0, index) + ' ' + text.slice(index + length)).replace(/\s+/g, ' ');
  }

  const title = text.replace(/\s+/g, ' ').trim();
  return { title, due, area, priority };
}
