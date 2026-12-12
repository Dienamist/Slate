import { useEffect, useRef } from 'react';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react';
import { pageScroll, scrollForThumbOffset, scrollPercent, thumbGeometry } from './scrollbar-math';

export interface ScrollBarProps {
  target: RefObject<HTMLElement | null>;
  orientation: 'horizontal' | 'vertical';
}

interface Metrics {
  viewport: number;
  content: number;
  /** Usable track length, or 0 when it needs re-measuring. */
  length: number;
}

const PAD = 2;
const MIN_THUMB = 32;

let uid = 0;

/**
 * A slim, draggable scrollbar in the shape of shadcn/ui's ScrollArea, drawn with
 * Paper Kit tokens. It follows an existing scroll element (it does not create one),
 * batches reads in requestAnimationFrame, and moves the thumb through a ref so no
 * React state is written per scroll event. The scroll/geometry measurements are
 * cached and only refreshed by a ResizeObserver, so a scroll costs one rAF and a
 * transform, not a layout read.
 */
export function ScrollBar({ target, orientation }: ScrollBarProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const thumbRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef(0);
  const metricsRef = useRef<Metrics>({ viewport: 0, content: 0, length: 0 });
  const dragRef = useRef<{ gap: number; trackStart: number; trackLength: number; size: number } | null>(null);
  const horizontal = orientation === 'horizontal';

  useEffect(() => {
    const el = target.current;
    const track = trackRef.current;
    if (!el || !track) return;

    if (!el.id) {
      uid += 1;
      el.id = `pk-scroll-${uid}`;
    }
    track.setAttribute('aria-controls', el.id);

    const metrics = metricsRef.current;
    const measure = () => {
      if (horizontal) {
        metrics.viewport = el.clientWidth;
        metrics.content = el.scrollWidth;
      } else {
        metrics.viewport = el.clientHeight;
        metrics.content = el.scrollHeight;
      }
      metrics.length = 0;
    };

    const update = () => {
      frameRef.current = 0;
      const scroll = horizontal ? el.scrollLeft : el.scrollTop;
      if (metrics.viewport <= 0 || metrics.content <= metrics.viewport) {
        track.hidden = true;
        metrics.length = 0;
        return;
      }
      // Unhide before measuring: a hidden track has no layout box.
      track.hidden = false;
      if (metrics.length <= 0) {
        metrics.length = (horizontal ? track.clientWidth : track.clientHeight) - PAD * 2;
      }
      const thumb = thumbRef.current;
      if (!thumb) return;
      const geom = thumbGeometry(metrics.viewport, metrics.content, scroll, metrics.length, MIN_THUMB);
      if (horizontal) {
        thumb.style.width = `${geom.size}px`;
        thumb.style.transform = `translate(${geom.offset}px, -50%)`;
      } else {
        thumb.style.height = `${geom.size}px`;
        thumb.style.transform = `translate(-50%, ${geom.offset}px)`;
      }
      track.setAttribute('aria-valuenow', String(scrollPercent(scroll, metrics.content, metrics.viewport)));
    };

    const schedule = () => {
      if (frameRef.current) return;
      frameRef.current = requestAnimationFrame(update);
    };

    el.addEventListener('scroll', schedule, { passive: true });
    // The target resizes with the viewport; its first child when column widths reflow.
    const observer = new ResizeObserver(() => {
      measure();
      schedule();
    });
    observer.observe(el);
    const first = el.firstElementChild;
    if (first) observer.observe(first);
    measure();
    schedule();

    return () => {
      el.removeEventListener('scroll', schedule);
      observer.disconnect();
      if (frameRef.current) cancelAnimationFrame(frameRef.current);
      frameRef.current = 0;
    };
  }, [target, horizontal]);

  function onThumbPointerDown(event: ReactPointerEvent<HTMLDivElement>): void {
    const el = target.current;
    const track = trackRef.current;
    const thumb = thumbRef.current;
    if (!el || !track || !thumb) return;
    event.preventDefault();
    thumb.setPointerCapture(event.pointerId);
    track.classList.add('pk-scrollbar--dragging');
    const metrics = metricsRef.current;
    if (metrics.length <= 0) metrics.length = (horizontal ? track.clientWidth : track.clientHeight) - PAD * 2;
    const rect = track.getBoundingClientRect();
    const trackStart = (horizontal ? rect.left : rect.top) + PAD;
    const pointer = horizontal ? event.clientX : event.clientY;
    const scroll = horizontal ? el.scrollLeft : el.scrollTop;
    const geom = thumbGeometry(metrics.viewport, metrics.content, scroll, metrics.length, MIN_THUMB);
    dragRef.current = { gap: pointer - trackStart - geom.offset, trackStart, trackLength: metrics.length, size: geom.size };
  }

  function onThumbPointerMove(event: ReactPointerEvent<HTMLDivElement>): void {
    const drag = dragRef.current;
    const el = target.current;
    if (!drag || !el) return;
    const metrics = metricsRef.current;
    const pointer = horizontal ? event.clientX : event.clientY;
    const offset = Math.max(0, Math.min(drag.trackLength - drag.size, pointer - drag.trackStart - drag.gap));
    const next = scrollForThumbOffset(offset, drag.trackLength, drag.size, metrics.content, metrics.viewport);
    if (horizontal) el.scrollLeft = next;
    else el.scrollTop = next;
  }

  function endDrag(event: ReactPointerEvent<HTMLDivElement>): void {
    const thumb = thumbRef.current;
    if (thumb?.hasPointerCapture(event.pointerId)) thumb.releasePointerCapture(event.pointerId);
    dragRef.current = null;
    trackRef.current?.classList.remove('pk-scrollbar--dragging');
  }

  function onTrackClick(event: ReactMouseEvent<HTMLDivElement>): void {
    if (event.target !== event.currentTarget) return;
    const el = target.current;
    const track = trackRef.current;
    if (!el || !track) return;
    const metrics = metricsRef.current;
    if (metrics.length <= 0) return;
    const scroll = horizontal ? el.scrollLeft : el.scrollTop;
    const geom = thumbGeometry(metrics.viewport, metrics.content, scroll, metrics.length, MIN_THUMB);
    if (!geom.visible) return;
    const rect = track.getBoundingClientRect();
    const pointer = (horizontal ? event.clientX : event.clientY) - (horizontal ? rect.left : rect.top) - PAD;
    const forward = pointer > geom.offset + geom.size / 2;
    const next = pageScroll(scroll, forward ? 1 : -1, metrics.viewport, metrics.content);
    if (horizontal) el.scrollLeft = next;
    else el.scrollTop = next;
  }

  return (
    <div
      ref={trackRef}
      className={`pk-scrollbar pk-scrollbar--${orientation}`}
      role="scrollbar"
      aria-orientation={orientation}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={0}
      hidden
      onClick={onTrackClick}
    >
      <div
        ref={thumbRef}
        className="pk-scrollbar__thumb"
        onPointerDown={onThumbPointerDown}
        onPointerMove={onThumbPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      />
    </div>
  );
}
