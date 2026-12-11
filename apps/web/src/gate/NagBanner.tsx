import type { Nag } from '@slate/core';
import { Button, sound } from '@slate/ui';
import { useEffect } from 'react';
import { clearBadge } from '../data/signal';
import './gate.css';

export interface NagBannerProps {
  nag: Nag;
  onAck(): void;
  onDone(): void;
}

export function NagBanner({ nag, onAck, onDone }: NagBannerProps) {
  useEffect(() => {
    sound.play('nag');
  }, []);

  function ack(): void {
    clearBadge();
    onAck();
  }

  function done(): void {
    clearBadge();
    onDone();
  }

  if (nag.level === 3) {
    return (
      <div className="gt-nag gt-nag--overlay" role="alert" aria-live="assertive">
        <p className="gt-nag__kicker">SIGNAL</p>
        <p className="gt-nag__message gt-nag__message--big">{nag.message}</p>
        <div className="gt-nag__actions">
          <Button className="gt-nag__button" onClick={ack}>
            On it
          </Button>
          <Button className="gt-nag__button" variant="primary" onClick={done}>
            Mark done
          </Button>
        </div>
        <p className="gt-nag__hint">On it snoozes the nag for 15 minutes.</p>
      </div>
    );
  }

  return (
    <div className="gt-nag" role="alert" aria-live="assertive">
      <p className="gt-nag__message">{nag.message}</p>
      <div className="gt-nag__actions">
        <Button className="gt-nag__button" onClick={ack}>
          On it
        </Button>
        <Button className="gt-nag__button" onClick={done}>
          Mark done
        </Button>
      </div>
    </div>
  );
}
