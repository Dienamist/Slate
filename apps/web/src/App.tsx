import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { useOmarchyThemeSync } from './data/omarchy-theme';
import { useSession } from './data/session';
import { useRoute } from './router';
import { Lock } from './screens/Lock';
import { Onboarding } from './screens/Onboarding';
import { Layout } from './shell/Layout';
import TodaySection from './sections/today/TodaySection';
import { ErrorBoundary } from './ErrorBoundary';
import { SignalLayer } from './SignalLayer';

const Kit = lazy(() => import('./routes/Kit'));
const BusinessSection = lazy(() => import('./sections/business/BusinessSection'));
const SchoolSection = lazy(() => import('./sections/school/SchoolSection'));
const TasksSection = lazy(() => import('./sections/tasks/TasksSection'));
const NotesSection = lazy(() => import('./sections/notes/NotesSection'));
const SettingsSection = lazy(() => import('./sections/settings/SettingsSection'));
const Stand = lazy(() => import('./sections/today/Stand'));

export type SectionId = 'today' | 'business' | 'school' | 'tasks' | 'notes' | 'settings';

export function sectionOf(route: string): SectionId {
  const first = route.split('/')[1] ?? '';
  return (['business', 'school', 'tasks', 'notes', 'settings'] as const).find((s) => s === first) ?? 'today';
}

function Loading() {
  return <p className="pk-loading">LOADING…</p>;
}

export function App() {
  const route = useRoute();
  const phase = useSession((s) => s.phase);
  const init = useSession((s) => s.init);
  useOmarchyThemeSync();
  useEffect(() => {
    void init();
  }, [init]);

  if (route.startsWith('/kit')) {
    return (
      <Suspense fallback={<Loading />}>
        <Kit />
      </Suspense>
    );
  }
  if (phase === 'loading') return <Loading />;
  if (phase === 'onboarding') return <Onboarding />;
  if (phase === 'locked') return <Lock />;

  if (route.startsWith('/stand')) {
    return (
      <Suspense fallback={<Loading />}>
        <Stand />
      </Suspense>
    );
  }

  const section = sectionOf(route);
  let body: ReactNode;
  switch (section) {
    case 'business':
      body = <BusinessSection />;
      break;
    case 'school':
      body = <SchoolSection />;
      break;
    case 'tasks':
      body = <TasksSection />;
      break;
    case 'notes':
      body = <NotesSection />;
      break;
    case 'settings':
      body = <SettingsSection />;
      break;
    default:
      body = <TodaySection />;
  }
  return (
    <>
      <Layout section={section}>
        <ErrorBoundary resetKey={route}>
          <Suspense fallback={<Loading />}>{body}</Suspense>
        </ErrorBoundary>
      </Layout>
      <ErrorBoundary resetKey="signal">
        <SignalLayer />
      </ErrorBoundary>
    </>
  );
}
