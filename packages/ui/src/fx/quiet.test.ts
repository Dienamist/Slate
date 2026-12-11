import { describe, expect, it } from 'vitest';
import { isWithinQuietHours, localHHMM } from './quiet';

describe('isWithinQuietHours', () => {
  it('handles a non-wrapping range', () => {
    expect(isWithinQuietHours('09:00', ['09:00', '17:00'])).toBe(true);
    expect(isWithinQuietHours('12:30', ['09:00', '17:00'])).toBe(true);
    expect(isWithinQuietHours('08:59', ['09:00', '17:00'])).toBe(false);
    expect(isWithinQuietHours('17:00', ['09:00', '17:00'])).toBe(false);
  });

  it('handles a range that wraps midnight', () => {
    expect(isWithinQuietHours('23:00', ['23:00', '06:00'])).toBe(true);
    expect(isWithinQuietHours('23:59', ['23:00', '06:00'])).toBe(true);
    expect(isWithinQuietHours('00:00', ['23:00', '06:00'])).toBe(true);
    expect(isWithinQuietHours('05:59', ['23:00', '06:00'])).toBe(true);
    expect(isWithinQuietHours('06:00', ['23:00', '06:00'])).toBe(false);
    expect(isWithinQuietHours('12:00', ['23:00', '06:00'])).toBe(false);
    expect(isWithinQuietHours('22:59', ['23:00', '06:00'])).toBe(false);
  });

  it('handles the owner quiet range 00:30-05:00', () => {
    expect(isWithinQuietHours('00:29', ['00:30', '05:00'])).toBe(false);
    expect(isWithinQuietHours('00:30', ['00:30', '05:00'])).toBe(true);
    expect(isWithinQuietHours('03:15', ['00:30', '05:00'])).toBe(true);
    expect(isWithinQuietHours('05:00', ['00:30', '05:00'])).toBe(false);
  });

  it('treats equal start and end as an empty range', () => {
    expect(isWithinQuietHours('12:00', ['12:00', '12:00'])).toBe(false);
  });
});

describe('localHHMM', () => {
  it('formats a UTC instant in a fixed-offset zone', () => {
    expect(localHHMM(new Date('2026-12-11T00:00:00Z'), 'Asia/Karachi')).toBe('05:00');
  });

  it('zero-pads hours and minutes', () => {
    expect(localHHMM(new Date('2026-12-11T03:04:00Z'), 'UTC')).toBe('03:04');
  });
});
