import { mergeLists, type CellConflict } from '../formats/list-merge';
import { mergeSignal } from '../formats/signal';
import { mergeText, type TextMergeResult } from './text-merge';

export type FileKind = 'signal' | 'list' | 'config' | 'inbox' | 'note';

export function fileKind(path: string, content?: string): FileKind {
  if (path.startsWith('signal/')) return 'signal';
  if (path.startsWith('inbox/')) return 'inbox';
  if (path.startsWith('.slate/')) return 'config';
  if (content !== undefined && /^---\r?\n(?:[^\n]*\n)*?type:\s*list\s*\r?\n/.test(content)) return 'list';
  return 'note';
}

export type Merger = (base: string, mine: string, theirs: string, path: string) => TextMergeResult;

/**
 * Per-kind merge strategies (SPEC §4.4). Lists and signal files get structured
 * mergers in Phases 2–3; until they are registered they fall back to line merge.
 */
const registry = new Map<FileKind, Merger>();

export function registerMerger(kind: FileKind, merger: Merger): void {
  registry.set(kind, merger);
}

export function mergeFile(
  path: string,
  base: string | null,
  mine: string | null,
  theirs: string | null,
): { text: string | null; conflict: boolean; cellConflicts?: CellConflict[] } {
  // Deletions: an edit always beats a delete, so nothing is lost.
  if (theirs === null && mine === null) return { text: null, conflict: false };
  if (theirs === null) return { text: mine === base ? null : mine, conflict: false };
  if (mine === null) return { text: theirs, conflict: false };

  const kind = fileKind(path, theirs);
  if (kind === 'list') return mergeLists(base ?? '', mine, theirs);
  if (kind === 'signal') return mergeSignal(base ?? '', mine, theirs);
  const custom = registry.get(kind);
  if (custom) return custom(base ?? '', mine, theirs, path);
  const merged = mergeText(base ?? '', mine, theirs, {
    unionInsertions: kind === 'inbox',
    mineLabel: 'mine',
    theirsLabel: 'theirs',
  });
  // Config: remote wins on a same-spot clash (markers would break the YAML).
  if (kind === 'config' && merged.conflict) return { text: theirs, conflict: false };
  return merged;
}
