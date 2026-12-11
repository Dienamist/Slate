import { addDays, type ListDoc } from '@slate/core';

export type AgendaSection = 'business' | 'school' | 'tasks';

export interface AgendaItem {
  section: AgendaSection;
  path: string;
  rowId: string;
  title: string;
  due: string;
  time: string | null;
  label: string;
}

export type Item = AgendaItem;

export interface AgendaLists {
  clients?: ListDoc | null;
  engagements?: ListDoc | null;
  deadlines?: ListDoc | null;
  courses?: ListDoc | null;
  tasks?: ListDoc | null;
}

export interface Agenda {
  dueToday: AgendaItem[];
  overdue: AgendaItem[];
  followUps: AgendaItem[];
}

const CLIENTS = 'business/clients.md';
const ENGAGEMENTS = 'business/engagements.md';
const DEADLINES = 'school/deadlines.md';
const TASKS = 'tasks/tasks.md';

const SECTION_ORDER: Record<AgendaSection, number> = { business: 0, school: 1, tasks: 2 };

function cell(row: Record<string, string>, key: string): string {
  return (row[key] ?? '').trim();
}

function dateOf(due: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(due);
  return match?.[1] ?? '';
}

function timeOf(due: string): string | null {
  const match = /^\d{4}-\d{2}-\d{2}T(\d{2}:\d{2})/.exec(due);
  return match?.[1] ?? null;
}

function isDone(value: string): boolean {
  return value.trim().toLowerCase() === 'done';
}

function courseCodes(courses: ListDoc | null | undefined): Map<string, string> {
  const map = new Map<string, string>();
  for (const row of courses?.rows ?? []) map.set(row.id, cell(row, 'code'));
  return map;
}

function fromClients(doc: ListDoc | null | undefined): AgendaItem[] {
  const out: AgendaItem[] = [];
  for (const row of doc?.rows ?? []) {
    const stage = cell(row, 'stage');
    const due = cell(row, 'due');
    if (isDone(stage) || due === '') continue;
    out.push({
      section: 'business',
      path: CLIENTS,
      rowId: row.id,
      title: cell(row, 'name') || 'Untitled client',
      due,
      time: timeOf(due),
      label: stage || 'CLIENT',
    });
  }
  return out;
}

function fromEngagements(doc: ListDoc | null | undefined): AgendaItem[] {
  const out: AgendaItem[] = [];
  for (const row of doc?.rows ?? []) {
    const status = cell(row, 'status');
    const due = cell(row, 'due');
    if (isDone(status) || due === '') continue;
    out.push({
      section: 'business',
      path: ENGAGEMENTS,
      rowId: row.id,
      title: cell(row, 'title') || 'Untitled engagement',
      due,
      time: timeOf(due),
      label: status || 'ENGAGEMENT',
    });
  }
  return out;
}

function fromDeadlines(doc: ListDoc | null | undefined, codes: Map<string, string>): AgendaItem[] {
  const out: AgendaItem[] = [];
  for (const row of doc?.rows ?? []) {
    const status = cell(row, 'status');
    const due = cell(row, 'due');
    if (status === 'Submitted' || status === 'Graded' || due === '') continue;
    const course = cell(row, 'course');
    out.push({
      section: 'school',
      path: DEADLINES,
      rowId: row.id,
      title: cell(row, 'title') || 'Untitled deadline',
      due,
      time: timeOf(due),
      label: codes.get(course) || course || 'DEADLINE',
    });
  }
  return out;
}

function fromTasks(doc: ListDoc | null | undefined): AgendaItem[] {
  const out: AgendaItem[] = [];
  for (const row of doc?.rows ?? []) {
    const status = cell(row, 'status');
    const due = cell(row, 'due');
    if (isDone(status) || due === '') continue;
    out.push({
      section: 'tasks',
      path: TASKS,
      rowId: row.id,
      title: cell(row, 'title') || 'Untitled task',
      due,
      time: timeOf(due),
      label: cell(row, 'priority') || cell(row, 'area') || 'TASK',
    });
  }
  return out;
}

function byTime(a: AgendaItem, b: AgendaItem): number {
  const at = a.time ?? '';
  const bt = b.time ?? '';
  if (at !== bt) return at < bt ? -1 : 1;
  const section = SECTION_ORDER[a.section] - SECTION_ORDER[b.section];
  if (section !== 0) return section;
  return a.title.localeCompare(b.title);
}

function bySectionThenDue(a: AgendaItem, b: AgendaItem): number {
  const section = SECTION_ORDER[a.section] - SECTION_ORDER[b.section];
  if (section !== 0) return section;
  if (a.due !== b.due) return a.due < b.due ? -1 : 1;
  return a.title.localeCompare(b.title);
}

export function collectAgenda(lists: AgendaLists, today: string): Agenda {
  const codes = courseCodes(lists.courses);
  const all = [
    ...fromClients(lists.clients),
    ...fromEngagements(lists.engagements),
    ...fromDeadlines(lists.deadlines, codes),
    ...fromTasks(lists.tasks),
  ];
  const followUpEnd = addDays(today, 3);

  const dueToday = all.filter((item) => dateOf(item.due) === today).sort(byTime);
  const overdue = all
    .filter((item) => {
      const date = dateOf(item.due);
      return date !== '' && date < today;
    })
    .sort(bySectionThenDue);
  const followUps = fromClients(lists.clients)
    .filter((item) => {
      const date = dateOf(item.due);
      return date >= today && date <= followUpEnd;
    })
    .sort((a, b) => (a.due !== b.due ? (a.due < b.due ? -1 : 1) : a.title.localeCompare(b.title)));

  return { dueToday, overdue, followUps };
}
