import { describe, expect, it } from 'vitest';
import { pageScroll, scrollForThumbOffset, scrollPercent, thumbGeometry } from './scrollbar-math';

describe('thumbGeometry', () => {
  it('is hidden when the content fits', () => {
    expect(thumbGeometry(800, 800, 0, 300).visible).toBe(false);
    expect(thumbGeometry(800, 500, 0, 300).visible).toBe(false);
    expect(thumbGeometry(0, 500, 0, 300).visible).toBe(false);
    expect(thumbGeometry(800, 500, 0, 0).visible).toBe(false);
  });

  it('sizes the thumb by the viewport/content ratio', () => {
    const g = thumbGeometry(500, 2000, 0, 300);
    expect(g.visible).toBe(true);
    expect(g.size).toBe(75);
    expect(g.offset).toBe(0);
  });

  it('never lets the thumb get shorter than the minimum', () => {
    const g = thumbGeometry(100, 10000, 0, 300, 32);
    expect(g.size).toBe(32);
  });

  it('moves the thumb proportionally to the scroll position', () => {
    const g = thumbGeometry(500, 2000, 750, 300);
    // size 75, so it can travel 225px; half way through the content.
    expect(g.size).toBe(75);
    expect(g.offset).toBe(112.5);
  });

  it('clamps out-of-range scroll values', () => {
    expect(thumbGeometry(500, 2000, -999, 300).offset).toBe(0);
    expect(thumbGeometry(500, 2000, 999999, 300).offset).toBe(225);
  });

  it('shrinks the thumb to the track when the track is shorter than the minimum', () => {
    const g = thumbGeometry(500, 2000, 0, 20, 32);
    expect(g.size).toBe(20);
    expect(g.offset).toBe(0);
  });
});

describe('scrollPercent', () => {
  it('reports 0–100 across the scrollable range', () => {
    expect(scrollPercent(0, 2000, 500)).toBe(0);
    expect(scrollPercent(750, 2000, 500)).toBe(50);
    expect(scrollPercent(1500, 2000, 500)).toBe(100);
  });

  it('is 0 when nothing scrolls and clamps out-of-range values', () => {
    expect(scrollPercent(0, 500, 500)).toBe(0);
    expect(scrollPercent(-10, 2000, 500)).toBe(0);
    expect(scrollPercent(9999, 2000, 500)).toBe(100);
  });
});

describe('scrollForThumbOffset', () => {
  it('inverts thumbGeometry', () => {
    const g = thumbGeometry(500, 2000, 750, 300);
    expect(scrollForThumbOffset(g.offset, 300, g.size, 2000, 500)).toBe(750);
  });

  it('clamps and handles a full-length thumb', () => {
    expect(scrollForThumbOffset(-50, 300, 75, 2000, 500)).toBe(0);
    expect(scrollForThumbOffset(9999, 300, 75, 2000, 500)).toBe(1500);
    expect(scrollForThumbOffset(50, 300, 300, 2000, 500)).toBe(0);
  });
});

describe('pageScroll', () => {
  it('pages one viewport in either direction', () => {
    expect(pageScroll(0, 1, 500, 2000)).toBe(500);
    expect(pageScroll(1000, -1, 500, 2000)).toBe(500);
  });

  it('clamps to the ends', () => {
    expect(pageScroll(100, -1, 500, 2000)).toBe(0);
    expect(pageScroll(1400, 1, 500, 2000)).toBe(1500);
  });
});
