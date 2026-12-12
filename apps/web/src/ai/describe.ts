import { isListFile, parseList, type ListDoc } from '@slate/core';
import type { Op } from '@slate/core/ai';

/** Human words for a review card (SPEC §8.2): a title and the field lines under it. */
export interface DescribedLine {
  label: string;
  value: string;
}

export interface DescribedOp {
  title: string;
  lines: DescribedLine[];
}

/** List texts by path (business/, school/, tasks/) so titles, column labels and row names are real. */
export type ListTexts = Record<string, string | null>;

function humanize(key: string): string {
  return key.replace(/[_-]+/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

function fileName(path: string): string {
  const base = path.split('/').pop() ?? path;
  return humanize(base.replace(/\.md$/i, ''));
}

function noteName(path: string): string {
  return fileName(path).toLowerCase();
}

function parseDoc(text: string | null | undefined): ListDoc | null {
  if (!text || !isListFile(text)) return null;
  try {
    return parseList(text);
  } catch {
    return null;
  }
}

function listTitle(path: string, doc: ListDoc | null): string {
  return doc?.schema.title ?? fileName(path);
}

function columnLabel(doc: ListDoc | null, key: string): string {
  const column = doc?.schema.columns.find((c) => c.key === key || c.label.toLowerCase() === key.toLowerCase());
  return column?.label ?? humanize(key);
}

function rowName(doc: ListDoc | null, id: string): string | null {
  const row = doc?.rows.find((r) => r.id === id);
  if (!row) return null;
  const preferred = ['name', 'title', 'label'];
  for (const key of preferred) {
    const value = row[key]?.trim();
    if (value) return value;
  }
  for (const column of doc?.schema.columns ?? []) {
    const value = row[column.key]?.trim();
    if (value) return value;
  }
  return null;
}

function valueLines(doc: ListDoc | null, values: Record<string, string>): DescribedLine[] {
  return Object.entries(values).map(([key, value]) => ({ label: columnLabel(doc, key), value }));
}

/** Turn one proposed op into plain words. `lists` is optional; without it, names come from the file paths. */
export function describeOp(op: Op, lists?: ListTexts): DescribedOp {
  switch (op.op) {
    case 'add_row': {
      const doc = parseDoc(lists?.[op.list]);
      return { title: `Add to ${listTitle(op.list, doc)}`, lines: valueLines(doc, op.values) };
    }
    case 'update_row': {
      const doc = parseDoc(lists?.[op.list]);
      const who = rowName(doc, op.id) ?? op.id;
      return { title: `Update ${who} in ${listTitle(op.list, doc)}`, lines: valueLines(doc, op.set) };
    }
    case 'add_task': {
      const doc = parseDoc(lists?.['tasks/tasks.md']);
      return { title: 'New task', lines: valueLines(doc, op.values) };
    }
    case 'append_note':
      return {
        title: `Add to note ${noteName(op.path)}`,
        lines: [
          { label: 'Note', value: op.path },
          { label: 'Text', value: op.markdown },
        ],
      };
    case 'suggest_signal':
      return { title: 'Suggested SIGNAL', lines: [{ label: 'SIGNAL', value: op.text }] };
    case 'ask':
      return { title: 'Question', lines: [{ label: 'Question', value: op.question }] };
  }
}
