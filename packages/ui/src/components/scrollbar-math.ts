/**
 * Pure geometry for ScrollBar (WP-13). Kept apart from the component so it can be
 * tested without a DOM: the browser test setup here is node only.
 */

export interface ThumbGeometry {
  visible: boolean;
  /** Length of the thumb along its track, in px. */
  size: number;
  /** Offset of the thumb from the start of the track, in px. */
  offset: number;
}

function clamp01(value: number): number {
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

/**
 * Size and offset of the thumb for a scroll area.
 * `viewport`/`content` are the scroll element's client and scroll lengths,
 * `scroll` is the current scroll offset, `track` is the usable track length
 * (already minus its padding).
 */
export function thumbGeometry(
  viewport: number,
  content: number,
  scroll: number,
  track: number,
  minThumb = 32,
): ThumbGeometry {
  if (viewport <= 0 || content <= 0 || track <= 0 || content <= viewport) {
    return { visible: false, size: 0, offset: 0 };
  }
  const size = Math.min(track, Math.max(minThumb, (track * viewport) / content));
  const maxScroll = content - viewport;
  const maxOffset = Math.max(0, track - size);
  const progress = maxScroll > 0 ? clamp01(scroll / maxScroll) : 0;
  return { visible: true, size, offset: progress * maxOffset };
}

/** Scroll offset (0–100) for `aria-valuenow`. */
export function scrollPercent(scroll: number, content: number, viewport: number): number {
  const maxScroll = content - viewport;
  if (maxScroll <= 0) return 0;
  return Math.round(clamp01(scroll / maxScroll) * 100);
}

/** The scroll offset that puts the thumb at `offset` along the track. */
export function scrollForThumbOffset(
  offset: number,
  track: number,
  thumbSize: number,
  content: number,
  viewport: number,
): number {
  const maxOffset = Math.max(0, track - thumbSize);
  const maxScroll = Math.max(0, content - viewport);
  if (maxOffset <= 0 || maxScroll <= 0) return 0;
  return clamp01(offset / maxOffset) * maxScroll;
}

/** Clicking the track pages one viewport toward the click, clamped to the ends. */
export function pageScroll(current: number, direction: 1 | -1, viewport: number, content: number): number {
  const maxScroll = Math.max(0, content - viewport);
  const next = current + direction * viewport;
  if (next < 0) return 0;
  if (next > maxScroll) return maxScroll;
  return next;
}
