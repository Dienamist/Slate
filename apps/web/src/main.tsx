import '@slate/ui/styles.css';
import { applyAppearance, loadAppearance } from '@slate/ui';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';

applyAppearance(loadAppearance());
registerSW({ immediate: true });

const el = document.getElementById('root');
if (!el) throw new Error('#root missing');
createRoot(el).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
