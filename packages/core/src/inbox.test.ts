import { describe, expect, it } from 'vitest';
import { appendCapture, markSorted, parseInbox } from './inbox';
import { resolveConflicts } from './sync/text-merge';

describe('inbox', () => {
  it('appends, parses and marks sorted', () => {
    let f = appendCapture(null, { time: '09:14', kind: 'text', device: 'ipad', text: 'call the printer\ntmrw' });
    f = appendCapture(f, { time: '09:20', kind: 'voice', device: 'imac', text: 'lab report' });
    expect(f).toBe('- 09:14 [text] [ipad] call the printer / tmrw\n- 09:20 [voice] [imac] lab report\n');
    const c = parseInbox(f);
    expect(c.map((x) => x.text)).toEqual(['call the printer / tmrw', 'lab report']);
    const sorted = markSorted(f, [0]);
    expect(parseInbox(sorted).map((x) => x.sorted)).toEqual([true, false]);
    expect(markSorted(sorted, [0])).toBe(sorted);
  });
});

describe('resolveConflicts', () => {
  const text = 'a\n<<<<<<< mine\nM\n=======\nT\n>>>>>>> theirs\nz';
  it('keeps one side', () => {
    expect(resolveConflicts(text, 'mine')).toBe('a\nM\nz');
    expect(resolveConflicts(text, 'theirs')).toBe('a\nT\nz');
  });
});
