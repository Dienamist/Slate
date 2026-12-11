import { describe, expect, it } from 'vitest';
import type { ListDoc } from '@slate/core';
import { collectAgenda } from './agenda';

function doc(rows: Array<{ id: string } & Record<string, string>>): ListDoc {
  return { schema: { title: 'Test', columns: [], views: [] }, rows, rawFrontmatter: null, rawSchemaKey: null, extraKeys: [] };
}

const TODAY = '2026-12-11';

const clients = doc([
  { id: 'c1', name: 'Acme', stage: 'Active', due: '2026-12-11' },
  { id: 'c2', name: 'Closed client', stage: 'Done', due: '2026-12-10' },
  { id: 'c3', name: 'Soon', stage: 'Lead', due: '2026-12-13' },
  { id: 'c4', name: 'Later', stage: 'Lead', due: '2026-12-16' },
  { id: 'c5', name: 'Overdue client', stage: 'Active', due: '2026-12-09' },
]);

const engagements = doc([
  { id: 'e1', title: 'Today engagement', status: 'Active', due: '2026-12-11' },
  { id: 'e2', title: 'Closed engagement', status: 'Done', due: '2026-12-11' },
  { id: 'e3', title: 'Late engagement', status: 'Active', due: '2026-12-08' },
]);

const courses = doc([
  { id: 'course1', code: 'CS101' },
  { id: 'course2', code: 'MATH201' },
]);

const deadlines = doc([
  { id: 'd1', title: 'Midterm', course: 'course1', status: 'Todo', due: '2026-12-11T09:00' },
  { id: 'd2', title: 'Past lab', course: 'course2', status: 'Doing', due: '2026-12-10T23:00' },
  { id: 'd3', title: 'Submitted quiz', course: 'course1', status: 'Submitted', due: '2026-12-10T10:00' },
  { id: 'd4', title: 'Graded project', course: 'course1', status: 'Graded', due: '2026-12-11T12:00' },
]);

const tasks = doc([
  { id: 't1', title: 'All-day task', status: 'Todo', priority: 'P1', due: '2026-12-11' },
  { id: 't2', title: 'Timed task', status: 'Doing', priority: 'P2', due: '2026-12-11T17:30' },
  { id: 't3', title: 'Closed task', status: 'Done', priority: 'P1', due: '2026-12-11' },
  { id: 't4', title: 'Overdue task', status: 'Todo', priority: 'P3', due: '2026-12-07' },
]);

const agenda = collectAgenda({ clients, engagements, deadlines, courses, tasks }, TODAY);

describe('collectAgenda', () => {
  it('collects and sorts due-today items with all-day items first', () => {
    const ids = agenda.dueToday.map((i) => i.rowId);
    expect(ids).toEqual(['c1', 'e1', 't1', 'd1', 't2']);
    expect(agenda.dueToday.map((i) => i.time)).toEqual([null, null, null, '09:00', '17:30']);
    expect(agenda.dueToday.find((i) => i.rowId === 'd1')).toMatchObject({
      section: 'school',
      title: 'Midterm',
      due: '2026-12-11T09:00',
      time: '09:00',
      label: 'CS101',
    });
  });

  it('lists overdue open rows grouped by section then due', () => {
    expect(agenda.overdue.map((i) => i.rowId)).toEqual(['e3', 'c5', 'd2', 't4']);
    expect(agenda.overdue.map((i) => i.section)).toEqual(['business', 'business', 'school', 'tasks']);
  });

  it('excludes rows closed in every list', () => {
    const ids = [...agenda.dueToday, ...agenda.overdue, ...agenda.followUps].map((i) => i.rowId);
    expect(ids).not.toContain('c2');
    expect(ids).not.toContain('e2');
    expect(ids).not.toContain('d3');
    expect(ids).not.toContain('d4');
    expect(ids).not.toContain('t3');
  });

  it('keeps follow-ups to open clients due today through today plus three days', () => {
    expect(agenda.followUps.map((i) => i.rowId)).toEqual(['c1', 'c3']);
    expect(agenda.followUps.map((i) => i.due)).toEqual(['2026-12-11', '2026-12-13']);
  });

  it('distinguishes date-only values from datetimes', () => {
    const allDay = agenda.dueToday.find((i) => i.rowId === 't1');
    const timed = agenda.dueToday.find((i) => i.rowId === 't2');
    expect(allDay).toMatchObject({ due: '2026-12-11', time: null });
    expect(timed).toMatchObject({ due: '2026-12-11T17:30', time: '17:30' });
    expect(agenda.overdue.find((i) => i.rowId === 'd2')?.time).toBe('23:00');
  });

  it('handles missing lists', () => {
    expect(collectAgenda({}, TODAY)).toEqual({ dueToday: [], overdue: [], followUps: [] });
  });
});
