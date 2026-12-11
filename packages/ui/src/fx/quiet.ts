/** Quiet-hours helpers (SPEC §8 sound auto-mute). Times are local "HH:MM" strings. */

function toMinutes(hhmm: string): number {
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!match) throw new RangeError(`Invalid HH:MM time: ${hhmm}`);
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    throw new RangeError(`Invalid HH:MM time: ${hhmm}`);
  }
  return hours * 60 + minutes;
}

/** Inclusive start, exclusive end. Ranges may wrap midnight. */
export function isWithinQuietHours(nowHHMM: string, range: [string, string]): boolean {
  const now = toMinutes(nowHHMM);
  const start = toMinutes(range[0]);
  const end = toMinutes(range[1]);
  if (start === end) return false;
  if (start < end) return now >= start && now < end;
  return now >= start || now < end;
}

/** Zero-padded 24-hour local time for `date` in `timeZone`. */
export function localHHMM(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  let hours = '00';
  let minutes = '00';
  for (const part of parts) {
    if (part.type === 'hour') hours = part.value;
    else if (part.type === 'minute') minutes = part.value;
  }
  const h = hours === '24' ? '00' : hours;
  return `${h.padStart(2, '0')}:${minutes.padStart(2, '0')}`;
}
