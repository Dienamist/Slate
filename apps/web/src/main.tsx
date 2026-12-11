import '@slate/ui/styles.css';
import { applyAppearance, loadAppearance } from '@slate/ui';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { useSession } from './data/session';

applyAppearance(loadAppearance());
/**
 * Updates never reload a page in use: a reload drops the in-memory key and lands on the lock
 * screen. A waiting update is applied only while Slate is locked (or not yet set up).
 */
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    const apply = () => void updateSW(true);
    if (useSession.getState().phase !== 'ready') return apply();
    const stop = useSession.subscribe((s) => {
      if (s.phase === 'locked' || s.phase === 'onboarding') {
        stop();
        apply();
      }
    });
  },
  onRegisteredSW(_url, reg) {
    if (!reg) return;
    const check = () => void reg.update().catch(() => undefined);
    setInterval(check, 60 * 60 * 1000);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check());
  },
});

const el = document.getElementById('root');
if (!el) throw new Error('#root missing');
createRoot(el).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
