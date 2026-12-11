import type { ReactNode } from 'react';

export interface CardProps {
  title?: string;
  kicker?: string;
  actions?: ReactNode;
  inverted?: boolean;
  children?: ReactNode;
}

export function Card({ title, kicker, actions, inverted = false, children }: CardProps) {
  const hasHead = Boolean(kicker || title || actions);

  return (
    <section className={['pk-card', inverted ? 'pk-card--inverted' : null].filter(Boolean).join(' ')}>
      {hasHead ? (
        <div className="pk-card__head">
          <div className="pk-card__titles">
            {kicker ? <span className="pk-card__kicker">{kicker}</span> : null}
            {title ? <h2 className="pk-card__title">{title}</h2> : null}
          </div>
          {actions ? <div className="pk-card__actions">{actions}</div> : null}
        </div>
      ) : null}
      <div className="pk-card__body">{children}</div>
    </section>
  );
}
