import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { mergeLists } from './list-merge';
import { COLUMN_TYPES, newList, parseList, serializeList, type Column, type ListSchema } from './list';

const CLIENTS = `---
type: list
title: Clients
columns:
  - { key: name,    label: Name,      type: text,     width: 220, pinned: true }
  - { key: company, label: Company,   type: text }
  - { key: stage,   label: Stage,     type: select,   options: [Lead, Talking, Proposal, Active, Paused, Done] }
  - { key: value,   label: Value,     type: currency, currency: PKR }
views:
  - { name: Active,    filter: "stage in [Proposal, Active]", sort: "due asc" }
---
| id   | name     | company   | stage    | value  |
|------|----------|-----------|----------|--------|
| k3f9 | Example  | Acme Ltd  | Proposal | 150000 |
| a1b2 | Pipe \\| Co | Two<br>lines |  |  |
`;

describe('list format', () => {
  it('parses the spec example, including escapes and padded hand-made tables', () => {
    const doc = parseList(CLIENTS);
    expect(doc.schema.title).toBe('Clients');
    expect(doc.schema.columns.map((c) => c.key)).toEqual(['name', 'company', 'stage', 'value']);
    expect(doc.schema.columns[0]).toMatchObject({ width: 220, pinned: true });
    expect(doc.rows[0]).toMatchObject({ id: 'k3f9', name: 'Example', stage: 'Proposal', value: '150000' });
    expect(doc.rows[1]).toMatchObject({ id: 'a1b2', name: 'Pipe | Co', company: 'Two\nlines' });
  });

  it('keeps hand-written frontmatter verbatim when only rows change', () => {
    const doc = parseList(CLIENTS);
    doc.rows[0]!.stage = 'Active';
    const out = serializeList(doc);
    expect(out.startsWith(CLIENTS.slice(0, CLIENTS.indexOf('---\n|')))).toBe(true);
    expect(out).toContain('| k3f9 | Example | Acme Ltd | Active | 150000 |');
    expect(out).toContain('| a1b2 | Pipe \\| Co | Two<br>lines |  |  |');
  });

  it('never drops table columns that are missing from the schema', () => {
    const text = CLIENTS.replace('| value  |\n|------|', '| value  | extra |\n|------|').replace('| 150000 |', '| 150000 | keep me |');
    const doc = parseList(text);
    expect(doc.extraKeys).toEqual(['extra']);
    expect(serializeList(doc)).toContain('keep me');
  });

  const str = fc.string({ maxLength: 12 }).map((s) => s.trim().replace(/<br>/g, ''));
  const keyArb = fc.stringMatching(/^[a-z][a-z0-9_]{0,7}$/);
  const colArb = (key: string): fc.Arbitrary<Column> =>
    fc.record({
      key: fc.constant(key),
      label: fc.string({ minLength: 1, maxLength: 12 }),
      type: fc.constantFrom(...COLUMN_TYPES),
      width: fc.option(fc.integer({ min: 40, max: 600 }), { nil: undefined }),
      options: fc.option(fc.array(fc.string({ minLength: 1, maxLength: 8 }), { maxLength: 4 }), { nil: undefined }),
    }).map((c) => {
      const out: Column = { key: c.key, label: c.label, type: c.type };
      if (c.width !== undefined) out.width = c.width;
      if (c.options !== undefined) out.options = c.options;
      return out;
    });
  const schemaArb: fc.Arbitrary<ListSchema> = fc
    .uniqueArray(keyArb.filter((k) => k !== 'id'), { minLength: 1, maxLength: 5 })
    .chain((keys) => fc.record({ title: fc.string({ minLength: 1, maxLength: 20 }), columns: fc.tuple(...keys.map(colArb)), views: fc.constant([]) }));

  it('round-trips any file the app wrote byte-identically (property)', () => {
    fc.assert(
      fc.property(schemaArb, fc.array(fc.array(str, { minLength: 5, maxLength: 5 }), { maxLength: 6 }), (schema, cells) => {
        const doc = newList(schema);
        const used = new Set<string>();
        doc.rows = cells.map((vals, i) => {
          const id = `r${i}x`;
          used.add(id);
          const row: Record<string, string> & { id: string } = { id };
          schema.columns.forEach((c, j) => (row[c.key] = vals[j] ?? ''));
          return row;
        });
        const once = serializeList(doc);
        const parsed = parseList(once);
        expect(parsed.schema).toEqual(schema);
        expect(parsed.rows).toEqual(doc.rows);
        expect(serializeList(parsed)).toBe(once);
      }),
      { numRuns: 300 },
    );
  });
});

describe('list merge', () => {
  const base = serializeList({
    ...newList({ title: 'T', columns: [{ key: 'name', label: 'Name', type: 'text' }, { key: 'stage', label: 'Stage', type: 'text' }], views: [] }),
    rows: [
      { id: 'aaaa', name: 'Ali', stage: 'Lead' },
      { id: 'bbbb', name: 'Sara', stage: 'Lead' },
    ],
  });
  const edit = (text: string, fn: (d: ReturnType<typeof parseList>) => void) => {
    const d = parseList(text);
    fn(d);
    return serializeList(d);
  };

  it('merges different cells of the same row', () => {
    const mine = edit(base, (d) => (d.rows[0]!.name = 'Ali Khan'));
    const theirs = edit(base, (d) => (d.rows[0]!.stage = 'Active'));
    const r = mergeLists(base, mine, theirs);
    expect(parseList(r.text).rows[0]).toMatchObject({ name: 'Ali Khan', stage: 'Active' });
    expect(r.cellConflicts).toEqual([]);
  });

  it('remote wins a same-cell clash and reports my value', () => {
    const mine = edit(base, (d) => (d.rows[1]!.stage = 'Talking'));
    const theirs = edit(base, (d) => (d.rows[1]!.stage = 'Proposal'));
    const r = mergeLists(base, mine, theirs);
    expect(parseList(r.text).rows[1]!.stage).toBe('Proposal');
    expect(r.cellConflicts).toEqual([{ row: 'bbbb', key: 'stage', mine: 'Talking' }]);
  });

  it('keeps rows added on both sides, in a sensible order', () => {
    const mine = edit(base, (d) => d.rows.splice(1, 0, { id: 'mmmm', name: 'Mine', stage: '' }));
    const theirs = edit(base, (d) => d.rows.push({ id: 'tttt', name: 'Theirs', stage: '' }));
    const r = mergeLists(base, mine, theirs);
    expect(parseList(r.text).rows.map((x) => x.id)).toEqual(['aaaa', 'mmmm', 'bbbb', 'tttt']);
  });

  it('delete wins over no-change, edit wins over delete', () => {
    const mineDel = edit(base, (d) => d.rows.splice(0, 1));
    expect(parseList(mergeLists(base, mineDel, base).text).rows.map((x) => x.id)).toEqual(['bbbb']);
    const theirsEdit = edit(base, (d) => (d.rows[0]!.stage = 'Active'));
    expect(parseList(mergeLists(base, mineDel, theirsEdit).text).rows.map((x) => x.id)).toEqual(['aaaa', 'bbbb']);
  });
});
