import { AiError } from '@slate/core/ai';
import { useEffect, useState } from 'react';
import { useSecret } from '../data/secrets';
import { suggestSignals, type Candidate } from './suggest';
import './ask.css';

/**
 * SIGNAL gate suggestion chips (SPEC §7.1, §8.2). Only suggestions: tapping fills the first
 * empty gate input. Quiet when there is no key or nothing to suggest; errors never block the gate.
 */
export function SuggestChips({ onPick }: { onPick(text: string): void }) {
  const { available } = useSecret('ai');
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!available) return;
    let live = true;
    const ctrl = new AbortController();
    setCandidates(null);
    setError(null);
    suggestSignals({ signal: ctrl.signal })
      .then((next) => {
        if (live) setCandidates(next);
      })
      .catch((err: unknown) => {
        if (!live || ctrl.signal.aborted) return;
        setError(err instanceof AiError ? err.message : 'Could not suggest right now.');
      });
    return () => {
      live = false;
      ctrl.abort();
    };
  }, [available]);

  if (!available) return null;

  if (error !== null) {
    return (
      <section className="sg" aria-label="Suggestions">
        <p className="sg-kicker">SUGGESTIONS</p>
        <p className="sg-error" role="status">
          {error}
        </p>
      </section>
    );
  }

  if (candidates === null) {
    return (
      <section className="sg" aria-label="Suggestions">
        <p className="sg-kicker">SUGGESTIONS</p>
        <p className="sg-hint">SUGGESTING…</p>
      </section>
    );
  }

  if (candidates.length === 0) return null;

  return (
    <section className="sg" aria-label="Suggestions">
      <p className="sg-kicker">SUGGESTIONS</p>
      <div className="sg-chips">
        {candidates.slice(0, 6).map((candidate) => (
          <button key={candidate.text} type="button" className="sg-chip" onClick={() => onPick(candidate.text)}>
            <span className="sg-chip__text">{candidate.text}</span>
            {candidate.why ? <span className="sg-chip__why">{candidate.why}</span> : null}
          </button>
        ))}
      </div>
    </section>
  );
}

export default SuggestChips;
