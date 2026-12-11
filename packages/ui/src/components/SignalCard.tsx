import { useId } from 'react';
import { Icon } from './Icon';

export type SignalStreakState = 'done' | 'missed' | 'skipped' | 'none';

export interface SignalCardProps {
  items: { id: string; text: string; done: boolean }[];
  streak: SignalStreakState[];
  onToggle(id: string): void;
}

export function SignalCard({ items, streak, onToggle }: SignalCardProps) {
  const titleId = useId();
  const counts: Record<SignalStreakState, number> = { done: 0, missed: 0, skipped: 0, none: 0 };
  for (const state of streak) counts[state] += 1;
  const streakLabel =
    `Last ${streak.length} days: ` +
    `${counts.done} done, ${counts.missed} missed, ${counts.skipped} skipped, ${counts.none} none.`;

  return (
    <section className="pk-signal" aria-labelledby={titleId}>
      <h2 className="pk-signal__title" id={titleId}>
        SIGNAL
      </h2>
      <ul className="pk-signal__list">
        {items.map((item, index) => (
          <li
            key={item.id}
            className={['pk-signal__item', item.done ? 'pk-signal__item--done' : null].filter(Boolean).join(' ')}
          >
            <span className="pk-signal__tag">S{index + 1}</span>
            <span className="pk-signal__text">{item.text}</span>
            <button
              type="button"
              className="pk-signal__check"
              aria-pressed={item.done}
              aria-label={`${item.done ? 'Mark not done' : 'Mark done'}: ${item.text}`}
              onClick={() => onToggle(item.id)}
            >
              {item.done ? <Icon name="check" size={16} /> : null}
            </button>
          </li>
        ))}
      </ul>
      <div className="pk-signal__streak" role="img" aria-label={streakLabel}>
        {streak.map((state, index) => (
          <span key={index} className={`pk-streak__cell pk-streak__cell--${state}`} />
        ))}
      </div>
    </section>
  );
}
