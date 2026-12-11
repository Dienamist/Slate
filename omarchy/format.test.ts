import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { newSignalDay, parseSignal, serializeSignal, skipSignalDay, type SignalDay } from '../packages/core/src/index';

/** The Omarchy helper writes SIGNAL files too: its Python format must match the TypeScript byte for byte. */
const SCRIPT = fileURLToPath(new URL('./plugin/bin/slate', import.meta.url));
const py = (cmd: string, input: string) => execFileSync('python3', [SCRIPT, cmd], { input, encoding: 'utf8' });

const days: SignalDay[] = [
  newSignalDay('2026-12-12', ['Send the proposal to Acme', 'Finish the networks lab report', 'Two hours deep work'], '2026-12-12T06:00:00+05:00', 'ipad'),
  { ...newSignalDay('2026-12-11', ['Quote "this" — and <!-- that -->', 'اردو اور English', 'emoji 🚀'], '2026-12-11T05:30:00+05:00', 'omarchy'), status: 'open' },
  skipSignalDay('2026-12-10', 'Sick: fever', '2026-12-10T07:00:00+05:00', 'iphone'),
  skipSignalDay('2026-12-09', 'null', '2026-12-09T07:00:00+05:00', 'iphone'),
];
const done = structuredClone(days[0]!);
done.items[1] = { ...done.items[1]!, done: true, doneAt: '2026-12-12T14:05:00+05:00', proof: 'submitted on "portal"' };
days.push(done);

describe('Omarchy helper SIGNAL format', () => {
  for (const day of days) {
    it(`serializes ${day.date} like the app`, () => {
      expect(py('_fmt-signal', JSON.stringify(day))).toBe(serializeSignal(day));
    });
    it(`parses ${day.date} like the app`, () => {
      const text = serializeSignal(day);
      expect(JSON.parse(py('_parse-signal', text))).toEqual(parseSignal(text));
    });
  }
});
