import {
  addDays,
  closeDayDue,
  inboxPath,
  localDate,
  parseInbox,
  parseSignal,
  signalPath,
  type SignalDay,
} from '@slate/core';
import { Button, Card, Modal, SignalCard, sound, TextInput, type SignalStreakState } from '@slate/ui';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useFile } from '../../data/hooks';
import { useList } from '../../data/lists';
import { cfg, toggleItem, useSignal } from '../../data/signal';
import { navigate } from '../../router';
import { collectAgenda, type AgendaItem, type AgendaSection } from './agenda';
import './today.css';

const SortSheet = lazy(() => import('../../ai/SortSheet'));

const CLIENTS = 'business/clients.md';
const ENGAGEMENTS = 'business/engagements.md';
const DEADLINES = 'school/deadlines.md';
const COURSES = 'school/courses.md';
const TASKS = 'tasks/tasks.md';

const SECTION_LABEL: Record<AgendaSection, string> = { business: 'BUSINESS', school: 'SCHOOL', tasks: 'TASKS' };
const SECTION_PATH: Record<AgendaSection, string> = { business: '/business', school: '/school', tasks: '/tasks' };
const SECTIONS = ['business', 'school', 'tasks'] as const;

const SCALE_START = 5 * 60;
const SCALE_END = 23 * 60 + 30;
const SCALE_SPAN = SCALE_END - SCALE_START;
const TICKS = ['05:00', '09:00', '13:00', '17:00', '21:00', '23:30'];

function useClock(ms = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

function minutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

function scalePosition(hhmm: string): number {
  return Math.min(100, Math.max(0, ((minutes(hhmm) - SCALE_START) / SCALE_SPAN) * 100));
}

function formatDue(due: string): string {
  return due.replace('T', ' ').slice(0, 16);
}

function shortDate(date: string): string {
  return date.slice(5);
}

function streakState(day: SignalDay | null, content: string | null, dayDate: string, today: string): SignalStreakState {
  if (content === null) return 'none';
  if (!day) return 'none';
  if (day.status === 'skipped') return 'skipped';
  if (day.items.length > 0 && day.items.every((item) => item.done)) return 'done';
  if (day.items.length > 0 && dayDate < today) return 'missed';
  return 'none';
}

function Timeline({ items, onGo }: { items: AgendaItem[]; onGo(item: AgendaItem): void }) {
  const allDay = items.filter((item) => item.time === null);
  const timed = items.filter((item) => item.time !== null);
  return (
    <div className="td-timeline">
      {allDay.length > 0 ? (
        <div className="td-timeline__all" aria-label="All day">
          {allDay.map((item) => (
            <button
              key={`${item.path}:${item.rowId}`}
              type="button"
              className="td-timeline__chip"
              onClick={() => onGo(item)}
            >
              <span className="td-timeline__chip-label">{item.label}</span>
              <span className="td-timeline__chip-title">{item.title}</span>
            </button>
          ))}
        </div>
      ) : null}
      <div className="td-timeline__track">
        <div className="td-timeline__rule" aria-hidden="true" />
        {TICKS.map((tick) => (
          <span key={tick} className="td-timeline__tick" style={{ left: `${scalePosition(tick)}%` }}>
            {tick}
          </span>
        ))}
        {timed.map((item, index) => (
          <button
            key={`${item.path}:${item.rowId}`}
            type="button"
            className="td-timeline__event"
            style={{
              // Anchor proportionally so items near 23:30 hang left and never clip.
              left: `${Math.min(100, Math.max(0, scalePosition(item.time ?? '00:00')))}%`,
              transform: `translateX(-${Math.min(100, Math.max(0, scalePosition(item.time ?? '00:00')))}%)`,
              maxWidth: '45%',
              top: `${28 + (index % 3) * 34}px`,
            }}
            onClick={() => onGo(item)}
          >
            <span className="td-timeline__time">{item.time}</span>
            <span className="td-timeline__event-title">{item.title}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function RowList({ items, onGo }: { items: AgendaItem[]; onGo(item: AgendaItem): void }) {
  return (
    <ul className="td-rows">
      {items.map((item) => (
        <li key={`${item.path}:${item.rowId}`}>
          <button type="button" className="td-row" onClick={() => onGo(item)}>
            <span className="td-row__label">{item.label}</span>
            <span className="td-row__title">{item.title}</span>
            <span className="td-row__due">{formatDue(item.due)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export default function TodaySection() {
  const now = useClock();
  const signal = useSignal();
  const date = signal.date;
  const day = signal.day;
  const today = localDate(now, cfg.time_zone);

  const clients = useList(CLIENTS).doc;
  const engagements = useList(ENGAGEMENTS).doc;
  const deadlines = useList(DEADLINES).doc;
  const courses = useList(COURSES).doc;
  const tasks = useList(TASKS).doc;
  const inbox = useFile(inboxPath(today));

  const streakDates = useMemo(() => Array.from({ length: 14 }, (_, index) => addDays(date, index - 13)), [date]);
  const signalFiles = [
    useFile(signalPath(streakDates[0]!)),
    useFile(signalPath(streakDates[1]!)),
    useFile(signalPath(streakDates[2]!)),
    useFile(signalPath(streakDates[3]!)),
    useFile(signalPath(streakDates[4]!)),
    useFile(signalPath(streakDates[5]!)),
    useFile(signalPath(streakDates[6]!)),
    useFile(signalPath(streakDates[7]!)),
    useFile(signalPath(streakDates[8]!)),
    useFile(signalPath(streakDates[9]!)),
    useFile(signalPath(streakDates[10]!)),
    useFile(signalPath(streakDates[11]!)),
    useFile(signalPath(streakDates[12]!)),
    useFile(signalPath(streakDates[13]!)),
  ];
  const parsedDays = signalFiles.map((file, index) =>
    file.content === null ? null : parseSignal(file.content, streakDates[index]!),
  );
  const streak: SignalStreakState[] = parsedDays.map((parsed, index) =>
    streakState(parsed, signalFiles[index]!.content, streakDates[index]!, date),
  );
  const skips = parsedDays
    .map((parsed, index) =>
      parsed?.status === 'skipped' && parsed.skipReason ? { date: streakDates[index]!, reason: parsed.skipReason } : null,
    )
    .filter((entry): entry is { date: string; reason: string } => entry !== null);

  const agenda = useMemo(
    () => collectAgenda({ clients, engagements, deadlines, courses, tasks }, today),
    [clients, engagements, deadlines, courses, tasks, today],
  );

  const [proofFor, setProofFor] = useState<string | null>(null);
  const [proof, setProof] = useState('');
  const [busy, setBusy] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);

  const inboxCount = inbox.content ? parseInbox(inbox.content).filter((capture) => !capture.sorted).length : 0;
  const openItems = day?.items.filter((item) => !item.done) ?? [];
  const doneCount = (day?.items.length ?? 0) - openItems.length;

  function go(item: AgendaItem): void {
    navigate(SECTION_PATH[item.section]);
  }

  function onToggle(id: string): void {
    const item = day?.items.find((entry) => entry.id === id);
    if (!day || !item) return;
    if (item.done) {
      void toggleItem(day, id).catch(() => undefined);
      return;
    }
    setProof('');
    setProofFor(id);
  }

  async function complete(id: string, proofText: string): Promise<void> {
    if (!day || busy) return;
    setBusy(true);
    const all = await toggleItem(day, id, proofText).catch(() => null);
    if (all !== null) sound.play(all ? 'signalAll' : 'signalDone');
    setBusy(false);
    setProofFor(null);
    setProof('');
  }

  function closeProof(): void {
    setProofFor(null);
    setProof('');
  }

  const overdueGroups = SECTIONS.map((section) => ({
    section,
    items: agenda.overdue.filter((item) => item.section === section),
  })).filter((group) => group.items.length > 0);

  return (
    <div className="td-section">
      <h1 className="td-title">TODAY</h1>

      <div className="td-signal-block">
        <SignalCard items={day?.items ?? []} streak={streak} onToggle={onToggle} />
        {day === null ? <p className="td-hint">No SIGNAL set for today.</p> : null}
        {day?.status === 'skipped' ? (
          <p className="td-hint">Skipped today{day.skipReason ? ` — ${day.skipReason}` : ''}.</p>
        ) : null}
        {skips.map((skip) => (
          <p className="td-signal__skip" key={skip.date}>
            Skipped {shortDate(skip.date)} — {skip.reason}
          </p>
        ))}
      </div>

      <Card title="DAY AT A GLANCE">
        {agenda.dueToday.length === 0 ? (
          <p className="td-hint">Nothing due today.</p>
        ) : (
          <Timeline items={agenda.dueToday} onGo={go} />
        )}
      </Card>

      <Card title="OVERDUE">
        {overdueGroups.length === 0 ? (
          <p className="td-hint">Nothing overdue.</p>
        ) : (
          overdueGroups.map((group) => (
            <div className="td-group" key={group.section}>
              <h3 className="td-group__title">
                {SECTION_LABEL[group.section]} · {group.items.length}
              </h3>
              <RowList items={group.items} onGo={go} />
            </div>
          ))
        )}
      </Card>

      <Card title="FOLLOW-UPS">
        {agenda.followUps.length === 0 ? (
          <p className="td-hint">No client follow-ups in the next three days.</p>
        ) : (
          <RowList items={agenda.followUps} onGo={go} />
        )}
      </Card>

      <Card title="INBOX">
        <div className="td-inbox">
          <p className="td-hint">
            {inboxCount === 0
              ? 'No unsorted captures today.'
              : `${inboxCount} unsorted capture${inboxCount === 1 ? '' : 's'} today.`}
          </p>
          {inboxCount > 0 ? <Button onClick={() => setSortOpen(true)}>SORT WITH AI</Button> : null}
        </div>
      </Card>

      {closeDayDue(now, cfg) ? (
        <Card title="CLOSE THE DAY">
          <div className="td-close">
            <span className="td-close__count">DONE {doneCount}</span>
            <span className="td-close__count">OPEN {openItems.length}</span>
          </div>
          {openItems.length > 0 ? (
            <ul className="td-close__list">
              {openItems.map((item, index) => (
                <li key={item.id}>
                  S{index + 1} · {item.text}
                </li>
              ))}
            </ul>
          ) : null}
          <p className="td-hint">Carry open items to tomorrow when you set the next SIGNAL.</p>
        </Card>
      ) : null}

      {sortOpen ? (
        <Suspense fallback={null}>
          <SortSheet open={sortOpen} onClose={() => setSortOpen(false)} />
        </Suspense>
      ) : null}

      <Modal open={proofFor !== null} title="PROOF (OPTIONAL)" onClose={closeProof}>
        <form
          className="td-proof"
          onSubmit={(event) => {
            event.preventDefault();
            if (proofFor) void complete(proofFor, proof);
          }}
        >
          <p className="td-hint">One line is enough. Skip it if the work speaks for itself.</p>
          <TextInput
            label="WHAT GOT DONE?"
            value={proof}
            autoFocus
            maxLength={160}
            onChange={(event) => setProof(event.target.value)}
          />
          <div className="td-proof__actions">
            <Button onClick={closeProof}>SKIP</Button>
            <Button type="submit" variant="primary" disabled={busy}>
              MARK DONE
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
