import type { SignalDay } from '@slate/core';
import { Button, Modal, sound, TextInput } from '@slate/ui';
import { lazy, Suspense, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { setSignals, skipToday, snoozeGate, snoozesLeft } from '../data/signal';
import './gate.css';

const SuggestChips = lazy(() => import('../ai/SuggestChips'));

export interface SignalGateProps {
  date: string;
  yesterday: SignalDay | null;
  suggestions: string[];
}

const HOLD_MS = 3000;

export function SignalGate({ date, yesterday, suggestions }: SignalGateProps) {
  const [texts, setTexts] = useState<string[]>(['', '', '']);
  const [snoozes, setSnoozes] = useState(() => snoozesLeft(date));
  const [hidden, setHidden] = useState(false);
  const [hold, setHold] = useState(0);
  const [skipOpen, setSkipOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const overlayRef = useRef<HTMLDivElement | null>(null);
  const holdTimer = useRef<number | null>(null);
  const holdStart = useRef<number | null>(null);

  useEffect(() => {
    const root = overlayRef.current;
    if (!root) return;
    root.querySelector<HTMLInputElement>('input')?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (event.key !== 'Tab') return;
      const nodes = Array.from(
        root.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'),
      ).filter((node) => node.offsetParent !== null || node === document.activeElement);
      if (nodes.length === 0) return;
      const first = nodes[0]!;
      const last = nodes[nodes.length - 1]!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [hidden, skipOpen]);

  function fill(value: string): void {
    const clean = value.trim();
    if (!clean) return;
    setTexts((current) => {
      const index = current.findIndex((text) => text.trim() === '');
      if (index < 0) return current;
      const next = [...current];
      next[index] = clean;
      return next;
    });
  }

  function clearHold(): void {
    if (holdTimer.current !== null) {
      window.clearInterval(holdTimer.current);
      holdTimer.current = null;
    }
  }

  function openSkip(): void {
    clearHold();
    holdStart.current = null;
    setHold(100);
    setReason('');
    setError(null);
    setSkipOpen(true);
  }

  function beginHold(): void {
    if (skipOpen || hidden || holdStart.current !== null) return;
    holdStart.current = Date.now();
    setHold(0);
    holdTimer.current = window.setInterval(() => {
      const started = holdStart.current;
      if (started === null) return;
      const percent = Math.min(100, ((Date.now() - started) / HOLD_MS) * 100);
      setHold(percent);
      if (percent >= 100) openSkip();
    }, 50);
  }

  function endHold(): void {
    if (holdStart.current === null) return;
    const elapsed = Date.now() - holdStart.current;
    holdStart.current = null;
    clearHold();
    if (elapsed >= HOLD_MS) openSkip();
    else setHold(0);
  }

  function cancelHold(): void {
    holdStart.current = null;
    clearHold();
    setHold(0);
  }

  function closeSkip(): void {
    setSkipOpen(false);
    setReason('');
    setError(null);
    setHold(0);
  }

  async function confirmSkip(): Promise<void> {
    const clean = reason.trim();
    if (!clean || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await skipToday(date, clean);
      setSkipOpen(false);
      setHidden(true);
    } catch (err) {
      setError((err as Error).message || 'Could not skip today.');
    } finally {
      setSubmitting(false);
    }
  }

  async function submit(): Promise<void> {
    const clean = texts.map((text) => text.trim());
    if (clean.some((text) => text === '') || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await setSignals(date, clean);
      sound.play('signalDone');
    } catch (err) {
      setError((err as Error).message || 'Could not set SIGNAL.');
    } finally {
      setSubmitting(false);
    }
  }

  function snooze(): void {
    if (snoozes <= 0) return;
    if (snoozeGate(date)) {
      setSnoozes((left) => Math.max(0, left - 1));
      setHidden(true);
    }
  }

  function onHoldKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>): void {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    if (event.repeat) return;
    beginHold();
  }

  function onHoldKeyUp(event: ReactKeyboardEvent<HTMLButtonElement>): void {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    endHold();
  }

  const unfinished = yesterday?.items.filter((item) => !item.done) ?? [];
  const hasEmpty = texts.some((text) => text.trim() === '');
  const ready = !hasEmpty && !submitting;
  const chips = Array.from(new Set(suggestions.map((chip) => chip.trim()).filter((chip) => chip !== '')));

  if (hidden) return null;

  return (
    <div className="gt-overlay" ref={overlayRef} role="dialog" aria-modal="true" aria-labelledby="gt-title">
      <div className="gt-panel">
        <h1 className="gt-title" id="gt-title">
          SIGNAL
        </h1>
        <p className="gt-subtitle">What three things actually move the needle today?</p>

        {unfinished.length > 0 ? (
          <section className="gt-yesterday" aria-label="Yesterday's unfinished SIGNAL items">
            <h2 className="gt-kicker">YESTERDAY, UNFINISHED</h2>
            <ul className="gt-yesterday__list">
              {unfinished.map((item, index) => (
                <li className="gt-yesterday__item" key={item.id}>
                  <span className="gt-yesterday__tag">S{index + 1}</span>
                  <span className="gt-yesterday__text">{item.text}</span>
                  <Button className="gt-carry" disabled={!hasEmpty} onClick={() => fill(item.text)}>
                    CARRY OVER
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <div className="gt-inputs">
          {texts.map((text, index) => (
            <TextInput
              key={index}
              className="gt-input"
              label={`SIGNAL ${index + 1}`}
              value={text}
              autoComplete="off"
              maxLength={160}
              onChange={(event) =>
                setTexts((current) => {
                  const next = [...current];
                  next[index] = event.target.value;
                  return next;
                })
              }
            />
          ))}
        </div>

        <Suspense fallback={null}>
          <Suspense fallback={null}>
          <SuggestChips onPick={fill} />
        </Suspense>
        </Suspense>

        {chips.length > 0 ? (
          <div className="gt-chips" role="group" aria-label="Suggestions">
            {chips.map((chip) => (
              <button key={chip} type="button" className="gt-chip" disabled={!hasEmpty} onClick={() => fill(chip)}>
                {chip}
              </button>
            ))}
          </div>
        ) : null}

        {error ? (
          <p className="gt-error" role="alert">
            {error}
          </p>
        ) : null}

        <div className="gt-set">
          <Button variant="primary" className="gt-set__button" disabled={!ready} onClick={() => void submit()}>
            {submitting ? 'SETTING…' : 'SET SIGNAL'}
          </Button>
        </div>

        <div className="gt-escapes">
          <Button className="gt-snooze" disabled={snoozes <= 0} onClick={snooze}>
            {`Snooze 10 min (${snoozes} left)`}
          </Button>
          <button
            type="button"
            className="gt-hold"
            aria-label="Hold for three seconds to skip today"
            onPointerDown={(event) => {
              event.preventDefault();
              beginHold();
            }}
            onPointerUp={endHold}
            onPointerCancel={cancelHold}
            onPointerLeave={cancelHold}
            onKeyDown={onHoldKeyDown}
            onKeyUp={onHoldKeyUp}
          >
            <span className="gt-hold__fill" style={{ width: `${hold}%` }} aria-hidden="true" />
            <span className="gt-hold__label">{hold >= 100 ? 'RELEASE TO SKIP' : 'HOLD 3S TO SKIP TODAY'}</span>
          </button>
        </div>
      </div>

      <Modal open={skipOpen} title="SKIP TODAY?" onClose={closeSkip}>
        <form
          className="gt-skip-form"
          onSubmit={(event) => {
            event.preventDefault();
            void confirmSkip();
          }}
        >
          <p className="gt-reason-hint">Skipping is recorded in the streak. A reason is required.</p>
          <TextInput
            label="REASON"
            value={reason}
            autoFocus
            maxLength={160}
            onChange={(event) => setReason(event.target.value)}
          />
          {error ? (
            <p className="gt-error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="gt-skip-actions">
            <Button onClick={closeSkip}>CANCEL</Button>
            <Button type="submit" variant="primary" disabled={reason.trim() === '' || submitting}>
              {submitting ? 'SKIPPING…' : 'SKIP TODAY'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
