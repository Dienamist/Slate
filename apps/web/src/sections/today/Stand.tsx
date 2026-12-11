import { localDate, localTime } from '@slate/core';
import { flashRegion } from '@slate/ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useList } from '../../data/lists';
import { cfg, useSignal } from '../../data/signal';
import { navigate } from '../../router';
import { collectAgenda } from './agenda';
import './today.css';

const CLIENTS = 'business/clients.md';
const DEADLINES = 'school/deadlines.md';
const COURSES = 'school/courses.md';

function cell(row: Record<string, string>, key: string): string {
  return (row[key] ?? '').trim();
}

function formatDue(due: string): string {
  return due.replace('T', ' ').slice(0, 16);
}

export default function Stand() {
  const [now, setNow] = useState(() => new Date());
  const mainRef = useRef<HTMLDivElement | null>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const signal = useSignal();
  const clients = useList(CLIENTS).doc;
  const deadlines = useList(DEADLINES).doc;
  const courses = useList(COURSES).doc;

  const today = localDate(now, cfg.time_zone);
  const time = localTime(now, cfg.time_zone);
  const hour = Number(time.slice(0, 2)) || 0;
  const shiftX = hour % 3;
  const shiftY = (hour >> 1) % 3;

  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(new Date());
      window.requestAnimationFrame(() => {
        if (mainRef.current) flashRegion(mainRef.current);
      });
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  const nextDeadline = useMemo(() => {
    const codes = new Map<string, string>((courses?.rows ?? []).map((row) => [row.id, cell(row, 'code')]));
    const open = (deadlines?.rows ?? [])
      .filter((row) => {
        const status = cell(row, 'status');
        const due = cell(row, 'due');
        if (due === '' || status === 'Submitted' || status === 'Graded') return false;
        return due.slice(0, 10) >= today;
      })
      .sort((a, b) => cell(a, 'due').localeCompare(cell(b, 'due')));
    const row = open[0];
    if (!row) return null;
    const course = cell(row, 'course');
    return {
      title: cell(row, 'title') || 'Untitled deadline',
      due: cell(row, 'due'),
      course: codes.get(course) || course,
    };
  }, [deadlines, courses, today]);

  const followUps = useMemo(
    () => collectAgenda({ clients, deadlines, courses }, today).followUps,
    [clients, deadlines, courses, today],
  );

  const items = signal.day?.items ?? [];

  function exit(): void {
    navigate('/');
  }

  return (
    <div
      className="td-stand"
      role="button"
      tabIndex={0}
      aria-label="Exit stand mode"
      onClick={exit}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          exit();
        }
      }}
      onPointerDown={(event) => {
        swipe.current = { x: event.clientX, y: event.clientY };
      }}
      onPointerUp={(event) => {
        const start = swipe.current;
        swipe.current = null;
        if (start && (Math.abs(event.clientX - start.x) > 30 || Math.abs(event.clientY - start.y) > 30)) exit();
      }}
    >
      <div
        className="td-stand__inner"
        ref={mainRef}
        style={{ transform: `translate(${shiftX}px, ${shiftY}px)` }}
      >
        <header className="td-stand__head">
          <h1 className="td-stand__title">SIGNAL</h1>
          <span className="td-stand__date">{today}</span>
        </header>

        {items.length === 0 ? (
          <p className="td-stand__empty">No SIGNAL set.</p>
        ) : (
          <ul className="td-stand__signals">
            {items.map((item, index) => (
              <li key={item.id} className={['td-stand__signal', item.done ? 'td-stand__signal--done' : null].filter(Boolean).join(' ')}>
                <span className="td-stand__tag">S{index + 1}</span>
                <span className="td-stand__signal-text">{item.text}</span>
              </li>
            ))}
          </ul>
        )}

        <section className="td-stand__block">
          <h2 className="td-stand__headline">NEXT DEADLINE</h2>
          {nextDeadline ? (
            <>
              <p className="td-stand__next-title">{nextDeadline.title}</p>
              <p className="td-stand__meta">
                {nextDeadline.course} · {formatDue(nextDeadline.due)}
              </p>
            </>
          ) : (
            <p className="td-stand__meta">None.</p>
          )}
        </section>

        <section className="td-stand__block">
          <h2 className="td-stand__headline">FOLLOW-UPS</h2>
          {followUps.length === 0 ? (
            <p className="td-stand__meta">None.</p>
          ) : (
            <ul className="td-stand__follow">
              {followUps.map((item) => (
                <li key={`${item.path}:${item.rowId}`}>
                  <span className="td-stand__follow-title">{item.title}</span>
                  <span className="td-stand__meta">{formatDue(item.due)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <footer className="td-stand__foot">REFRESHED {time}</footer>
      </div>
    </div>
  );
}
