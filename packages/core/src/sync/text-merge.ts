import { diff3Merge } from 'node-diff3';

export interface TextMergeResult {
  text: string;
  conflict: boolean;
}

export interface TextMergeOptions {
  /** When both sides only inserted lines at the same spot, keep both (theirs first) instead of a conflict. Used for append-only logs like the inbox. */
  unionInsertions?: boolean;
  mineLabel?: string;
  theirsLabel?: string;
}

const MARKER = /^(<{7}|={7}|>{7})( |$)/m;

export function hasConflictMarkers(text: string): boolean {
  return MARKER.test(text) && /^<{7}( |$)/m.test(text) && /^>{7}( |$)/m.test(text);
}

/** Line-based 3-way merge. Same-spot clashes become Git-style conflict markers, so nothing is lost. */
export function mergeText(base: string, mine: string, theirs: string, opts: TextMergeOptions = {}): TextMergeResult {
  if (mine === theirs) return { text: mine, conflict: false };
  if (mine === base) return { text: theirs, conflict: false };
  if (theirs === base) return { text: mine, conflict: false };

  const split = (s: string) => s.split('\n');
  const regions = diff3Merge(split(mine), split(base), split(theirs), { excludeFalseConflicts: true });
  const out: string[] = [];
  let conflict = false;
  for (const r of regions) {
    if (r.ok) {
      out.push(...r.ok);
      continue;
    }
    const c = r.conflict;
    if (!c) continue;
    if (opts.unionInsertions && c.o.length === 0) {
      out.push(...c.b, ...c.a);
      continue;
    }
    conflict = true;
    out.push(`<<<<<<< ${opts.mineLabel ?? 'mine'}`, ...c.a, '=======', ...c.b, `>>>>>>> ${opts.theirsLabel ?? 'theirs'}`);
  }
  return { text: out.join('\n'), conflict };
}
