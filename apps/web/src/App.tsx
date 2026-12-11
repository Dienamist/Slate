import { APP_SHORT } from '@slate/core';
import { lazy, Suspense } from 'react';
import { navigate, useRoute } from './router';

const Kit = lazy(() => import('./routes/Kit'));

export function App() {
  const route = useRoute();
  if (route.startsWith('/kit')) {
    return (
      <Suspense fallback={<p style={{ padding: 24 }}>LOADING KIT…</p>}>
        <Kit />
      </Suspense>
    );
  }
  return (
    <main style={{ padding: 32, maxWidth: 720, margin: '0 auto' }}>
      <h1 style={{ fontSize: '2.4rem' }}>{APP_SHORT}</h1>
      <p>Phase 0. The Paper Kit lives at /kit.</p>
      <button type="button" onClick={() => navigate('/kit')}>
        OPEN KIT →
      </button>
    </main>
  );
}
