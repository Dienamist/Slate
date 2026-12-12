import { AiError } from '@slate/core/ai';
import { Button, Sheet, TextInput } from '@slate/ui';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { noteRoute } from '../sections/notes/names';
import { navigate } from '../router';
import { ask, type AskResult, type AskSource } from './ask';
import './ask.css';

export interface AskSheetProps {
  open: boolean;
  onClose(): void;
}

function sourceRoute(source: AskSource): string {
  if (source.path.startsWith('notes/')) return `/notes/${noteRoute(source.path)}`;
  if (source.path.startsWith('business/')) return '/business';
  if (source.path.startsWith('school/')) return '/school';
  if (source.path.startsWith('tasks/')) return '/tasks';
  return '/';
}

function sourceLabel(source: AskSource): string {
  const id = source.id ? ` #${source.id}` : '';
  return `${source.path}${id}`;
}

function errorFor(err: unknown): { message: string; key: boolean } {
  if (err instanceof AiError) {
    if (err.kind === 'key') return { message: 'Add an AI key in Settings → AI', key: true };
    return { message: err.message, key: false };
  }
  return { message: err instanceof Error ? err.message : 'Something went wrong.', key: false };
}

function usageLine(result: AskResult): string {
  const total = result.usage.promptTokens + result.usage.completionTokens;
  const cost = result.cost === null ? 'cost unavailable' : `~$${result.cost.toFixed(4)}`;
  return `${total} tokens · ${cost}${result.model ? ` · ${result.model}` : ''}`;
}

export function AskSheet({ open, onClose }: AskSheetProps) {
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AskResult | null>(null);
  const [error, setError] = useState<{ message: string; key: boolean } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  function close(): void {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
    onClose();
  }

  function openSettings(): void {
    close();
    navigate('/settings');
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const clean = question.trim();
    if (clean === '' || busy) return;
    const ctrl = new AbortController();
    abortRef.current?.abort();
    abortRef.current = ctrl;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const answer = await ask(clean, { signal: ctrl.signal });
      if (!ctrl.signal.aborted) setResult(answer);
    } catch (err) {
      if (!ctrl.signal.aborted) setError(errorFor(err));
    } finally {
      if (abortRef.current === ctrl) abortRef.current = null;
      if (!ctrl.signal.aborted) setBusy(false);
    }
  }

  function goTo(source: AskSource): void {
    close();
    navigate(sourceRoute(source));
  }

  return (
    <Sheet open={open} title="ASK" onClose={close}>
      <form className="ask-form" onSubmit={(event) => void submit(event)}>
        <TextInput
          label="QUESTION"
          value={question}
          autoComplete="off"
          maxLength={400}
          placeholder="Which clients haven't replied in a week?"
          onChange={(event) => setQuestion(event.target.value)}
        />
        <div className="ask-form__actions">
          <Button type="submit" variant="primary" disabled={question.trim() === '' || busy}>
            {busy ? 'ASKING…' : 'ASK'}
          </Button>
        </div>
      </form>

      {error ? (
        <div className="ask-error" role="alert">
          <p className="ask-error__text">{error.message}</p>
          {error.key ? <Button onClick={openSettings}>OPEN SETTINGS</Button> : null}
        </div>
      ) : null}

      {result ? (
        <div className="ask-result">
          <p className="ask-answer">{result.answer}</p>

          {result.sources.length > 0 ? (
            <section className="ask-sources" aria-label="Sources">
              <h3 className="ask-kicker">SOURCES</h3>
              <ul className="ask-sources__list">
                {result.sources.map((source, index) => (
                  <li key={`${source.path}-${source.id ?? ''}-${index}`}>
                    <button type="button" className="ask-source" onClick={() => goTo(source)}>
                      <span className="ask-source__path">{sourceLabel(source)}</span>
                      {source.quote ? <span className="ask-source__quote">{source.quote}</span> : null}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <p className="ask-meter">{usageLine(result)}</p>

          <details className="ask-context">
            <summary className="ask-context__summary">CONTEXT SENT</summary>
            <pre className="ask-context__text">{result.contextSent}</pre>
          </details>
        </div>
      ) : null}
    </Sheet>
  );
}

export default AskSheet;
