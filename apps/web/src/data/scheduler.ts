import type { SyncEngine } from '@slate/core';

export const PULL_EVERY_MS = 60_000;
export const PUSH_IDLE_MS = 4_000;

interface SchedulerOptions {
  autoLockMin: number;
  onLock(): void;
  onLocalWrite(): void;
}

/**
 * Sync timing (SPEC §4.3): pull on start and every 60 s while visible; push after 4 s idle,
 * on blur, on page hide, and when the network comes back. Auto-lock after N minutes hidden.
 */
export function startScheduler(engine: SyncEngine, opts: SchedulerOptions): () => void {
  let pushTimer: ReturnType<typeof setTimeout> | null = null;
  let hiddenAt: number | null = null;
  const quiet = () => undefined; // errors surface through engine status

  const pull = () => {
    if (document.visibilityState === 'visible') engine.sync().catch(quiet);
  };
  const pushNow = () => {
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = null;
    if (engine.getStatus().pending > 0) engine.push().catch(quiet);
  };
  const onWrite = () => {
    opts.onLocalWrite();
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(pushNow, PUSH_IDLE_MS);
  };
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      pushNow();
      return;
    }
    if (hiddenAt && opts.autoLockMin > 0 && Date.now() - hiddenAt > opts.autoLockMin * 60_000) {
      hiddenAt = null;
      opts.onLock();
      return;
    }
    hiddenAt = null;
    pull();
  };

  const interval = setInterval(pull, PULL_EVERY_MS);
  window.addEventListener('slate:local-write', onWrite);
  window.addEventListener('blur', pushNow);
  window.addEventListener('pagehide', pushNow);
  window.addEventListener('online', pull);
  document.addEventListener('visibilitychange', onVisibility);
  engine.sync().catch(quiet);

  return () => {
    clearInterval(interval);
    if (pushTimer) clearTimeout(pushTimer);
    window.removeEventListener('slate:local-write', onWrite);
    window.removeEventListener('blur', pushNow);
    window.removeEventListener('pagehide', pushNow);
    window.removeEventListener('online', pull);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}

/** Manual "sync now". */
export function syncNow(engine: SyncEngine): Promise<unknown> {
  return engine.sync();
}
