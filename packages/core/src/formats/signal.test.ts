import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../config';
import { isoLocal, nagDue, needsGate, signalDate } from '../schedule';
import { mergeSignal, newSignalDay, parseSignal, serializeSignal, signalPath } from './signal';

const SPEC = `---
date: 2026-12-11
set_at: 2026-12-11T08:42:10+05:00
set_on: ipad
status: open            # open | done | skipped
skip_reason: null
---
# SIGNAL — Thu 11 Dec 2026

- [ ] **S1** Send the proposal to the client  <!-- id:s1 done_at: -->
- [x] **S2** Finish lab report for the networks course  <!-- id:s2 done_at:2026-12-11T14:05:00+05:00 proof:"submitted on portal" -->
- [ ] **S3** Two hours of deep work on the data engine  <!-- id:s3 done_at: -->
`;

describe('signal file', () => {
  it('parses the spec example', () => {
    const d = parseSignal(SPEC);
    expect(d).toMatchObject({ date: '2026-12-11', setOn: 'ipad', status: 'open', skipReason: null });
    expect(d.items[1]).toEqual({ id: 's2', text: 'Finish lab report for the networks course', done: true, doneAt: '2026-12-11T14:05:00+05:00', proof: 'submitted on portal' });
    expect(signalPath('2026-12-11')).toBe('signal/2026/2026-12-11.md');
  });

  it('serializes canonically and round-trips byte-identically', () => {
    const once = serializeSignal(parseSignal(SPEC));
    expect(once).toBe(SPEC.replace('status: open            # open | done | skipped', 'status: open').replace('Thu 11 Dec', 'Fri 11 Dec')); // the spec's example has the weekday wrong
    expect(serializeSignal(parseSignal(once))).toBe(once);
    const fresh = serializeSignal(newSignalDay('2026-12-12', ['A "quoted" <!-- x --> thing', 'B', 'C'], '2026-12-12T05:10:00+05:00', 'imac'));
    expect(serializeSignal(parseSignal(fresh))).toBe(fresh);
  });

  const base = serializeSignal(newSignalDay('2026-12-11', ['one', 'two', 'three'], '2026-12-11T06:00:00+05:00', 'ipad'));
  const tweak = (fn: (d: ReturnType<typeof parseSignal>) => void) => {
    const d = parseSignal(base);
    fn(d);
    return serializeSignal(d);
  };

  it('merges items independently: done beats open', () => {
    const mine = tweak((d) => Object.assign(d.items[0]!, { done: true, doneAt: '2026-12-11T10:00:00+05:00' }));
    const theirs = tweak((d) => Object.assign(d.items[2]!, { done: true, doneAt: '2026-12-11T11:00:00+05:00' }));
    const out = parseSignal(mergeSignal(base, mine, theirs).text);
    expect(out.items.map((i) => i.done)).toEqual([true, false, true]);
    const undo = tweak(() => undefined);
    expect(parseSignal(mergeSignal(mine, undo, mine).text).items[0]!.done).toBe(true);
  });

  it('text edit: the later writer (mine, pushing now) wins; all done → status done', () => {
    const mine = tweak((d) => (d.items[1]!.text = 'two (mine)'));
    const theirs = tweak((d) => {
      d.items[1]!.text = 'two (theirs)';
      d.items.forEach((i) => Object.assign(i, { done: true, doneAt: 'x' }));
    });
    const out = parseSignal(mergeSignal(base, mine, theirs).text);
    expect(out.items[1]!.text).toBe('two (mine)');
    expect(out.status).toBe('done');
  });
});

describe('schedule', () => {
  const cfg = DEFAULT_CONFIG; // Asia/Karachi = UTC+5
  const at = (iso: string) => new Date(iso);

  it('day starts at 05:00 local', () => {
    expect(signalDate(at('2026-12-11T23:59:00Z'), cfg)).toBe('2026-12-11'); // 04:59 on the 12th local
    expect(signalDate(at('2026-12-12T00:00:00Z'), cfg)).toBe('2026-12-12'); // 05:00 local
    expect(isoLocal(at('2026-12-11T03:42:10Z'), 'Asia/Karachi')).toBe('2026-12-11T08:42:10+05:00');
  });

  it('gate is needed until the day is set or skipped', () => {
    expect(needsGate(null)).toBe(true);
    expect(needsGate(parseSignal(SPEC))).toBe(false);
  });

  const open = parseSignal(SPEC);
  it('ladder: level 1 every 90 min before 13:00, level 2 every 45 before 18:00, level 3 every 20 until 23:30', () => {
    expect(nagDue({ now: at('2026-12-11T05:00:00Z'), cfg, day: open, lastNagAt: null })).toMatchObject({ level: 1, itemId: 's1' }); // 10:00
    const t10 = at('2026-12-11T05:00:00Z').getTime();
    expect(nagDue({ now: at('2026-12-11T06:00:00Z'), cfg, day: open, lastNagAt: t10 })).toBeNull(); // 60 min later
    expect(nagDue({ now: at('2026-12-11T06:31:00Z'), cfg, day: open, lastNagAt: t10 })).toMatchObject({ level: 1 });
    expect(nagDue({ now: at('2026-12-11T09:00:00Z'), cfg, day: open, lastNagAt: null })).toMatchObject({ level: 2 }); // 14:00
    const n = nagDue({ now: at('2026-12-11T14:00:00Z'), cfg, day: open, lastNagAt: null }); // 19:00
    expect(n).toMatchObject({ level: 3 });
    expect(n!.message).toContain('S1');
    expect(n!.message).toContain('4h 30m left');
    expect(nagDue({ now: at('2026-12-11T18:40:00Z'), cfg, day: open, lastNagAt: null })).toBeNull(); // 23:40 after day end
    expect(nagDue({ now: at('2026-12-11T20:00:00Z'), cfg, day: open, lastNagAt: null })).toBeNull(); // 01:00 quiet
  });

  it('unset gate nags every 10 min; snooze and all-done stop nags', () => {
    const t = at('2026-12-11T04:00:00Z'); // 09:00
    expect(nagDue({ now: t, cfg, day: null, lastNagAt: null })?.message).toContain('not set');
    expect(nagDue({ now: t, cfg, day: null, lastNagAt: t.getTime() - 5 * 60_000 })).toBeNull();
    expect(nagDue({ now: t, cfg, day: open, lastNagAt: null, snoozedUntil: t.getTime() + 1 })).toBeNull();
    const done = parseSignal(SPEC);
    done.items.forEach((i) => (i.done = true));
    done.status = 'done';
    expect(nagDue({ now: t, cfg, day: done, lastNagAt: null })).toBeNull();
  });
});
