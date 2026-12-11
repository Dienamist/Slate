import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { base64ToUtf8, utf8ToBase64 } from './encoding';
import { mergeText } from './text-merge';

const lines = fc.array(fc.constantFrom('a', 'b', 'c', 'd', 'e', 'f'), { maxLength: 12 });
const doc = lines.map((l) => l.join('\n'));

describe('mergeText', () => {
  it('returns the changed side when only one side changed', () => {
    fc.assert(
      fc.property(doc, doc, (base, changed) => {
        expect(mergeText(base, changed, base).text).toBe(changed);
        expect(mergeText(base, base, changed).text).toBe(changed);
      }),
    );
  });

  it('never loses a line that either side added', () => {
    fc.assert(
      fc.property(doc, fc.string({ minLength: 1, maxLength: 5 }), fc.string({ minLength: 1, maxLength: 5 }), fc.nat(12), fc.nat(12), (base, x, y, i, j) => {
        const b = base.split('\n');
        const mine = [...b];
        mine.splice(Math.min(i, mine.length), 0, `MINE:${x}`);
        const theirs = [...b];
        theirs.splice(Math.min(j, theirs.length), 0, `THEIRS:${y}`);
        const out = mergeText(base, mine.join('\n'), theirs.join('\n')).text;
        expect(out).toContain(`MINE:${x}`);
        expect(out).toContain(`THEIRS:${y}`);
      }),
    );
  });

  it('is clean for non-overlapping edits', () => {
    const r = mergeText('1\n2\n3\n4\n5', 'one\n2\n3\n4\n5', '1\n2\n3\n4\nfive');
    expect(r).toEqual({ text: 'one\n2\n3\n4\nfive', conflict: false });
  });
});

describe('encoding', () => {
  it('round-trips any unicode string byte-identically', () => {
    fc.assert(fc.property(fc.string({ unit: 'grapheme' }), (s) => base64ToUtf8(utf8ToBase64(s)) === s));
    expect(base64ToUtf8(utf8ToBase64('﻿x'))).toBe('﻿x');
  });
});
