import { newList, serializeList, type Column, type Row } from '@slate/core';
import { describe, expect, it } from 'vitest';
import { buildSuggestContext, collectOpen, collectStalled, type TodayParts } from './suggest';

const TODAY: TodayParts = { today: '2026-12-12', now: '10:00', weekday: 'Saturday', timeZone: 'Asia/Karachi' };

function list(title: string, columns: Column[], rows: Row[]): string {
  return serializeList({ ...newList({ title, columns, views: [] }), rows });
}

const TASK_COLUMNS: Column[] = [
  { key: 'title', label: 'Title', type: 'text' },
  { key: 'due', label: 'Due', type: 'datetime' },
  { key: 'status', label: 'Status', type: 'select', options: ['Todo', 'Done'] },
];

const tasks = list('Tasks', TASK_COLUMNS, [
  { id: 't1', title: 'Overdue task', due: '2026-12-10T09:00', status: 'Todo' },
  { id: 't2', title: 'Today task', due: '2026-12-12T17:00', status: 'Todo' },
  { id: 't3', title: 'In two days', due: '2026-12-14', status: 'Todo' },
  { id: 't4', title: 'Too far', due: '2026-12-15', status: 'Todo' },
  { id: 't5', title: 'Done task', due: '2026-12-10', status: 'Done' },
  { id: 't6', title: 'No date', due: '', status: 'Todo' },
]);

const deadlines = list(
  'Deadlines',
  [
    { key: 'title', label: 'Title', type: 'text' },
    { key: 'due', label: 'Due', type: 'datetime' },
    { key: 'status', label: 'Status', type: 'select', options: ['Open', 'Submitted'] },
  ],
  [
    { id: 'd1', title: 'Late essay', due: '2026-12-11', status: 'Open' },
    { id: 'd2', title: 'Submitted essay', due: '2026-12-11', status: 'Submitted' },
  ],
);

const clients = list(
  'Clients',
  [
    { key: 'name', label: 'Name', type: 'text' },
    { key: 'next', label: 'Next step', type: 'date' },
    { key: 'stage', label: 'Stage', type: 'select', options: ['Lead', 'Active', 'Done'] },
  ],
  [
    { id: 'c1', name: 'Acme', next: '2026-12-01', stage: 'Active' },
    { id: 'c2', name: 'Fresh', next: '2026-12-20', stage: 'Lead' },
    { id: 'c3', name: 'Closed', next: '2026-12-01', stage: 'Done' },
  ],
);

const engagements = list(
  'Engagements',
  [
    { key: 'title', label: 'Title', type: 'text' },
    { key: 'last', label: 'Last contact', type: 'datetime' },
    { key: 'status', label: 'Status', type: 'text' },
  ],
  [{ id: 'e1', title: 'Website build', last: '2026-12-05T12:00', status: 'Active' }],
);

const LISTS = {
  'tasks/tasks.md': tasks,
  'school/deadlines.md': deadlines,
  'business/clients.md': clients,
  'business/engagements.md': engagements,
  'notes/x.md': '# not a list\n',
};

describe('collectOpen', () => {
  it('keeps overdue and due-within-two-days open items, drops done and later ones', () => {
    expect(collectOpen(LISTS, TODAY.today).map((item) => item.id)).toEqual(['t1', 'd1', 't2', 't3']);
  });

  it('uses the list path and title', () => {
    const items = collectOpen(LISTS, TODAY.today);
    expect(items.find((item) => item.id === 'd1')).toMatchObject({
      path: 'school/deadlines.md',
      title: 'Late essay',
      due: '2026-12-11',
    });
  });
});

describe('collectStalled', () => {
  it('keeps business rows whose date columns are past and drops done or future ones', () => {
    expect(collectStalled(LISTS, TODAY.today).map((item) => item.id)).toEqual(['c1', 'e1']);
  });

  it('reports the past date column by label', () => {
    const items = collectStalled(LISTS, TODAY.today);
    expect(items.find((item) => item.id === 'c1')?.past).toEqual(['Next step 2026-12-01']);
    expect(items.find((item) => item.id === 'e1')?.past).toEqual(['Last contact 2026-12-05']);
  });
});

describe('buildSuggestContext', () => {
  it('includes open and stalled items as compact lines', () => {
    const ctx = buildSuggestContext(LISTS, TODAY);
    expect(ctx).toContain('Today: Saturday 2026-12-12, 10:00, time zone Asia/Karachi.');
    expect(ctx).toContain('- tasks/tasks.md id=t1 | Overdue task | due 2026-12-10T09:00');
    expect(ctx).toContain('- business/clients.md id=c1 | Acme | Next step 2026-12-01');
    expect(ctx).not.toContain('t4');
    expect(ctx).not.toContain('c2');
    expect(ctx).not.toContain('c3');
  });

  it('says (none) when there is nothing to suggest', () => {
    const ctx = buildSuggestContext({}, TODAY);
    expect(ctx).toContain('(none)');
    expect(ctx).not.toMatch(/^- /m);
  });
});
