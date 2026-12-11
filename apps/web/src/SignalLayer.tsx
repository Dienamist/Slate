import { sound } from '@slate/ui';
import { useMemo } from 'react';
import { useList } from './data/lists';
import { clearBadge, toggleItem, useNag, useSignal } from './data/signal';
import { NagBanner } from './gate/NagBanner';
import { SignalGate } from './gate/SignalGate';
import { collectAgenda } from './sections/today/agenda';

/**
 * The forcing function (SPEC §7): the gate sits in front of everything until today's SIGNAL
 * is set, snoozed or skipped; nags show on every screen while items are open.
 */
export function SignalLayer() {
  const state = useSignal();
  const { nag, ack } = useNag(state);
  const suggestions = useGateSuggestions(state.date, state.gate);

  if (state.gate) return <SignalGate date={state.date} yesterday={state.yesterday} suggestions={suggestions} />;
  if (!nag) return null;
  return (
    <NagBanner
      nag={nag}
      onAck={ack}
      onDone={() => {
        const day = state.day;
        ack();
        if (!day || !nag.itemId) return;
        void toggleItem(day, nag.itemId).then((all) => {
          sound.play(all ? 'signalAll' : 'signalDone');
          if (all) clearBadge();
        });
      }}
    />
  );
}

/** Non-AI candidates until Phase 6: overdue first, then due today. */
function useGateSuggestions(today: string, active: boolean): string[] {
  const clients = useList('business/clients.md').doc;
  const engagements = useList('business/engagements.md').doc;
  const deadlines = useList('school/deadlines.md').doc;
  const courses = useList('school/courses.md').doc;
  const tasks = useList('tasks/tasks.md').doc;
  return useMemo(() => {
    if (!active) return [];
    const a = collectAgenda({ clients, engagements, deadlines, courses, tasks }, today);
    const seen = new Set<string>();
    return [...a.overdue, ...a.dueToday, ...a.followUps]
      .map((i) => i.title)
      .filter((t) => t && !seen.has(t) && seen.add(t))
      .slice(0, 6);
  }, [active, today, clients, engagements, deadlines, courses, tasks]);
}
