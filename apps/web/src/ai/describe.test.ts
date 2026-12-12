import { describe, expect, it } from 'vitest';
import { newList, serializeList } from '@slate/core';
import { Op } from '@slate/core/ai';
import { describeOp } from './describe';

const clients = serializeList({
  ...newList({
    title: 'Clients',
    columns: [
      { key: 'name', label: 'Name', type: 'text' },
      { key: 'stage', label: 'Stage', type: 'select', options: ['Lead', 'Active'] },
    ],
    views: [],
  }),
  rows: [{ id: 'k3f9', name: 'Ahmed', stage: 'Lead' }],
});

const tasks = serializeList({
  ...newList({
    title: 'Tasks',
    columns: [
      { key: 'title', label: 'Title', type: 'text' },
      { key: 'due', label: 'Due', type: 'datetime' },
    ],
    views: [],
  }),
  rows: [],
});

const lists = { 'business/clients.md': clients, 'tasks/tasks.md': tasks };

describe('describeOp', () => {
  it('names a new client row from the list title and its column labels', () => {
    const op = Op.parse({ op: 'add_row', list: 'business/clients.md', values: { name: 'Nadia', stage: 'Lead' } });
    expect(describeOp(op, lists)).toEqual({
      title: 'Add to Clients',
      lines: [
        { label: 'Name', value: 'Nadia' },
        { label: 'Stage', value: 'Lead' },
      ],
    });
  });

  it('looks up the row name for an update', () => {
    const op = Op.parse({ op: 'update_row', list: 'business/clients.md', id: 'k3f9', set: { stage: 'Active' } });
    expect(describeOp(op, lists)).toEqual({
      title: 'Update Ahmed in Clients',
      lines: [{ label: 'Stage', value: 'Active' }],
    });
  });

  it('falls back to the file path for a list it was not given', () => {
    const op = Op.parse({ op: 'add_row', list: 'school/deadlines.md', values: { course_code: 'CS101' } });
    expect(describeOp(op)).toEqual({
      title: 'Add to Deadlines',
      lines: [{ label: 'Course Code', value: 'CS101' }],
    });
  });

  it('uses the task list columns for add_task', () => {
    const op = Op.parse({ op: 'add_task', values: { title: 'Send quote', due: '2026-12-14T10:00' } });
    expect(describeOp(op, lists)).toEqual({
      title: 'New task',
      lines: [
        { label: 'Title', value: 'Send quote' },
        { label: 'Due', value: '2026-12-14T10:00' },
      ],
    });
  });

  it('names the note for append_note', () => {
    const op = Op.parse({ op: 'append_note', path: 'notes/ideas.md', markdown: '- Dark mode stand' });
    expect(describeOp(op)).toEqual({
      title: 'Add to note ideas',
      lines: [
        { label: 'Note', value: 'notes/ideas.md' },
        { label: 'Text', value: '- Dark mode stand' },
      ],
    });
  });

  it('describes suggestions and questions', () => {
    expect(describeOp(Op.parse({ op: 'suggest_signal', text: 'Finish the lab report' }))).toEqual({
      title: 'Suggested SIGNAL',
      lines: [{ label: 'SIGNAL', value: 'Finish the lab report' }],
    });
    expect(describeOp(Op.parse({ op: 'ask', question: 'Is Ahmed existing or new?' }))).toEqual({
      title: 'Question',
      lines: [{ label: 'Question', value: 'Is Ahmed existing or new?' }],
    });
  });
});
