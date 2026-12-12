import { newList, serializeList, type Column, type Row } from '@slate/core';
import { describe, expect, it } from 'vitest';
import { buildAskContext, type TodayParts } from './ask';

const TODAY: TodayParts = { today: '2026-12-12', now: '10:00', weekday: 'Saturday', timeZone: 'Asia/Karachi' };

function list(title: string, columns: Column[], rows: Row[]): string {
  return serializeList({ ...newList({ title, columns, views: [] }), rows });
}

describe('buildAskContext', () => {
  it('writes today, each list heading, a full CSV header and quoted cells', () => {
    const clients = list(
      'Clients',
      [
        { key: 'name', label: 'Name', type: 'text' },
        { key: 'note', label: 'Note', type: 'text' },
      ],
      [{ id: 'k3f9', name: 'Acme, Inc.', note: 'He said "hi"' }],
    );
    const ctx = buildAskContext({ 'business/clients.md': clients }, [], TODAY);
    expect(ctx).toContain('Today: Saturday 2026-12-12, 10:00, time zone Asia/Karachi.');
    expect(ctx).toContain('## List business/clients.md — "Clients"');
    expect(ctx).toContain('id,name,note');
    expect(ctx).toContain('k3f9,"Acme, Inc.","He said ""hi"""');
  });

  it('caps each list at 300 rows', () => {
    const rows: Row[] = Array.from({ length: 305 }, (_, i) => ({ id: `r${i}`, name: `Row ${i}` }));
    const tasks = list('Tasks', [{ key: 'name', label: 'Name', type: 'text' }], rows);
    const ctx = buildAskContext({ 'tasks/tasks.md': tasks }, [], TODAY);
    const rowLines = ctx.split('\n').filter((line) => /^r\d+,/.test(line));
    expect(rowLines).toHaveLength(300);
    expect(rowLines.at(-1)).toMatch(/^r299,/);
  });

  it('caps notes at 40 and each note at 1500 characters', () => {
    const notes = Array.from({ length: 45 }, (_, i) => ({ path: `notes/n${i}.md`, text: `Note ${i}\n${'x'.repeat(2000)}` }));
    expect((buildAskContext({}, notes, TODAY).match(/^## Note /gm) ?? [])).toHaveLength(40);

    const long = buildAskContext({}, [{ path: 'notes/long.md', text: 'y'.repeat(2500) }], TODAY);
    expect(long).toContain('y'.repeat(1500));
    expect(long).not.toContain('y'.repeat(1501));
  });

  it('ignores files that are not lists', () => {
    const ctx = buildAskContext({ 'notes/readme.md': '# Not a list\n' }, [], TODAY);
    expect(ctx).not.toContain('## List');
  });
});
