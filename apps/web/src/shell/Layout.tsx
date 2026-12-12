import { DEFAULT_CONFIG, inboxPath, parseInbox } from '@slate/core';
import {
  fullRefresh,
  Grain,
  Icon,
  isWithinQuietHours,
  localHHMM,
  sound,
  StatusLine,
  type IconName,
  type StatusState,
} from '@slate/ui';
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import type { SectionId } from '../App';
import { useFile } from '../data/hooks';
import { useSession } from '../data/session';
import { navigate } from '../router';
import { Capture } from './Capture';
import './shell.css';

interface NavItem {
  id: SectionId;
  label: string;
  path: string;
  icon?: IconName;
}

const NAV: NavItem[] = [
  { id: 'today', label: 'TODAY', path: '/', icon: 'today' },
  { id: 'business', label: 'BUSINESS', path: '/business', icon: 'business' },
  { id: 'school', label: 'SCHOOL', path: '/school', icon: 'school' },
  { id: 'tasks', label: 'TASKS', path: '/tasks', icon: 'tasks' },
  { id: 'notes', label: 'NOTES', path: '/notes', icon: 'notes' },
];

const AskSheet = lazy(() => import('../ai/AskSheet'));

const TZ = DEFAULT_CONFIG.time_zone;

function go(path: string): void {
  sound.play('refresh');
  void fullRefresh();
  navigate(path);
}

/** The installed app frame: navigation, status line, global capture. */
export function Layout({ section, children }: { section: SectionId; children: ReactNode }) {
  const status = useSession((s) => s.status);
  const engine = useSession((s) => s.engine);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [askOpen, setAskOpen] = useState(false);

  const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
  const inbox = useFile(inboxPath(today));
  const inboxCount = inbox.content ? parseInbox(inbox.content).filter((c) => !c.sorted).length : 0;

  useEffect(() => {
    sound.unlockOnFirstGesture();
    sound.setQuietCheck(() => isWithinQuietHours(localHHMM(new Date(), TZ), DEFAULT_CONFIG.signal.quiet_hours));
  }, []);

  useEffect(() => {
    let lastG = 0;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (captureOpen) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === 'c') {
        event.preventDefault();
        setCaptureOpen(true);
        return;
      }
      if (key === 'g') {
        lastG = Date.now();
        return;
      }
      if (Date.now() - lastG <= 1000) {
        const destinations: Record<string, string> = {
          t: '/',
          b: '/business',
          s: '/school',
          k: '/tasks',
          n: '/notes',
        };
        const path = destinations[key];
        if (path) {
          lastG = 0;
          event.preventDefault();
          go(path);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [captureOpen]);

  let state: StatusState = 'synced';
  let pending = 0;
  let conflicts = 0;
  let refreshedAt: Date | undefined;
  if (status) {
    pending = status.pending;
    conflicts = status.conflicts.length;
    if (status.state === 'offline') state = 'offline';
    else if (conflicts > 0) state = 'conflict';
    else if (status.state === 'error' || status.state === 'auth') state = 'error';
    else if (status.state === 'syncing' && status.pending > 0) state = 'pending';
    if (status.lastPullAt) refreshedAt = new Date(status.lastPullAt);
  }

  function syncNow(): void {
    void engine?.sync().catch(() => undefined);
  }

  return (
    <>
      <Grain />
      <nav className="sh-nav" aria-label="Sections">
        {NAV.map((item) => {
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={['sh-nav__item', active ? 'sh-nav__item--active' : null].filter(Boolean).join(' ')}
              aria-current={active ? 'page' : undefined}
              onClick={() => go(item.path)}
            >
              {item.icon ? <Icon name={item.icon} size={24} /> : null}
              <span className="sh-nav__label">{item.label}</span>
              {item.id === 'today' && inboxCount > 0 ? (
                <span className="sh-badge" aria-label={`${inboxCount} unsorted captures`}>
                  {inboxCount > 99 ? '99+' : inboxCount}
                </span>
              ) : null}
            </button>
          );
        })}
        <button
          type="button"
          className={['sh-nav__item', 'sh-nav__ask'].filter(Boolean).join(' ')}
          aria-haspopup="dialog"
          onClick={() => setAskOpen(true)}
        >
          <span className="sh-nav__label">ASK</span>
        </button>
        <button
          type="button"
          className={['sh-nav__item', 'sh-nav__settings', section === 'settings' ? 'sh-nav__item--active' : null]
            .filter(Boolean)
            .join(' ')}
          aria-current={section === 'settings' ? 'page' : undefined}
          onClick={() => go('/settings')}
        >
          <span className="sh-nav__label">SETTINGS</span>
        </button>
      </nav>

      <main className="sh-main">
        <div className="sh-main__inner">{children}</div>
      </main>

      <button type="button" className="sh-capture" aria-label="Capture" onClick={() => setCaptureOpen(true)}>
        <Icon name="capture" size={24} />
      </button>

      <div
        className="sh-status"
        role="button"
        tabIndex={0}
        aria-label="Sync now"
        onClick={syncNow}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            syncNow();
          }
        }}
      >
        <StatusLine state={state} pending={pending} conflicts={conflicts} refreshedAt={refreshedAt} />
      </div>

      <Capture open={captureOpen} onClose={() => setCaptureOpen(false)} />

      {askOpen ? (
        <Suspense fallback={null}>
          <AskSheet open={askOpen} onClose={() => setAskOpen(false)} />
        </Suspense>
      ) : null}
    </>
  );
}
