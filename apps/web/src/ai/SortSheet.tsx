import { appendCapture, localTime } from '@slate/core';
import {
  AiError,
  isWriteOp,
  Op,
  opConfidence,
  type OpResult,
  type SortResult,
} from '@slate/core/ai';
import { Button, Sheet, TextArea, TextInput } from '@slate/ui';
import { useEffect, useMemo, useState } from 'react';
import { cfg } from '../data/signal';
import { updateFile, useSession } from '../data/session';
import { navigate } from '../router';
import { describeOp, type ListTexts } from './describe';
import { applyAccepted, loadAiSettings, readLists, runSort } from './engine';
import './sort.css';

type SortPayload = SortResult & { inboxPath: string };
type CardStatus = 'pending' | 'applied' | 'rejected' | 'copied' | 'answered';

interface Card {
  id: number;
  op: Op;
  status: CardStatus;
  result?: OpResult;
  editing?: boolean;
  draft?: Record<string, string>;
  editError?: string;
  answer?: string;
}

interface SortError {
  kind: string;
  message: string;
  raw?: string;
}

function errorOf(err: unknown): SortError {
  if (err instanceof AiError) return { kind: err.kind, message: err.message, raw: err.raw };
  return { kind: 'unknown', message: err instanceof Error ? err.message : 'Sorting failed.' };
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function formatCost(cost: number | null): string {
  return cost === null ? 'cost unknown' : `$${cost.toFixed(4)}`;
}

function confidenceBar(confidence: number): string {
  const filled = Math.max(0, Math.min(10, Math.round(confidence * 10)));
  return `${'■'.repeat(filled)}${'□'.repeat(10 - filled)}`;
}

function humanize(key: string): string {
  return key.replace(/[_-]+/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

const CAPTURE_LINE = /^(\d+)\. \[[^\]]*\] (.*)$/;

/** The captures in the prompt context, keyed by their number, so cards can quote them. */
function parseCaptures(contextSent: string): Map<number, string> {
  const map = new Map<number, string>();
  for (const line of contextSent.split('\n')) {
    const match = CAPTURE_LINE.exec(line);
    if (match) map.set(Number(match[1]), match[2] ?? '');
  }
  return map;
}

function statusText(card: Card): string | null {
  switch (card.status) {
    case 'applied':
      return '✓ APPLIED';
    case 'copied':
      return 'Copied — paste it in the SIGNAL gate';
    case 'answered':
      return '✓ ADDED — the next sort will see it.';
    case 'rejected':
      return 'REJECTED';
    default:
      return null;
  }
}

export function SortSheet({ open, onClose }: { open: boolean; onClose(): void }) {
  const [phase, setPhase] = useState<'sorting' | 'error' | 'ready'>('sorting');
  const [sort, setSort] = useState<SortPayload | null>(null);
  const [cards, setCards] = useState<Card[]>([]);
  const [lists, setLists] = useState<ListTexts>({});
  const [error, setError] = useState<SortError | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    let live = true;
    setPhase('sorting');
    setSort(null);
    setCards([]);
    setLists({});
    setError(null);
    setBusy(false);
    setActionError(null);

    void (async () => {
      try {
        const [result, listTexts] = await Promise.all([
          runSort(ctrl.signal),
          readLists().catch((): ListTexts => ({})),
        ]);
        if (!live) return;

        let nextCards: Card[] = result.ops.map((op, index) => ({ id: index, op, status: 'pending' }));
        if (loadAiSettings().autoApply) {
          const auto = nextCards.filter((card) => isWriteOp(card.op) && (opConfidence(card.op) ?? 0) >= 0.95);
          if (auto.length) {
            try {
              const outcomes = await applyAccepted(auto.map((card) => card.op), {
                inboxPath: result.inboxPath,
                captureLines: result.captureLines,
              });
              if (!live) return;
              nextCards = nextCards.map((card) => {
                const index = auto.findIndex((entry) => entry.id === card.id);
                if (index < 0) return card;
                const outcome = outcomes[index];
                return outcome ? { ...card, result: outcome, status: outcome.ok ? 'applied' : 'pending' } : card;
              });
            } catch {
              // Leave the cards for review when the notes cannot be written.
            }
          }
        }
        if (!live) return;

        setSort(result);
        setLists(listTexts);
        setCards(nextCards);
        setPhase('ready');
      } catch (err) {
        if (!live || ctrl.signal.aborted) return;
        setError(errorOf(err));
        setPhase('error');
      }
    })();

    return () => {
      live = false;
      ctrl.abort();
    };
  }, [open, nonce]);

  const captures = useMemo(() => parseCaptures(sort?.contextSent ?? ''), [sort]);
  const eligibleCount = cards.filter(
    (card) => card.status === 'pending' && isWriteOp(card.op) && (opConfidence(card.op) ?? 0) >= 0.85,
  ).length;

  function updateCard(id: number, patch: Partial<Card>): void {
    setCards((prev) => prev.map((card) => (card.id === id ? { ...card, ...patch } : card)));
  }

  function changeDraft(id: number, key: string, value: string): void {
    setCards((prev) =>
      prev.map((card) =>
        card.id === id && card.draft
          ? { ...card, draft: { ...card.draft, [key]: value }, editError: undefined }
          : card,
      ),
    );
  }

  function startEdit(card: Card): void {
    if (card.op.op === 'ask') return;
    let draft: Record<string, string> = {};
    if (card.op.op === 'append_note') draft = { markdown: card.op.markdown };
    else if (card.op.op === 'suggest_signal') draft = { text: card.op.text };
    else if ('values' in card.op) draft = { ...card.op.values };
    else if ('set' in card.op) draft = { ...card.op.set };
    updateCard(card.id, { editing: true, draft, editError: undefined });
  }

  function cancelEdit(card: Card): void {
    updateCard(card.id, { editing: false, draft: undefined, editError: undefined });
  }

  function saveEdit(card: Card): void {
    const draft = card.draft ?? {};
    let candidate: unknown;
    switch (card.op.op) {
      case 'add_row':
      case 'add_task':
        candidate = { ...card.op, values: draft };
        break;
      case 'update_row':
        candidate = { ...card.op, set: draft };
        break;
      case 'append_note':
        candidate = { ...card.op, markdown: draft.markdown ?? '' };
        break;
      case 'suggest_signal':
        candidate = { ...card.op, text: draft.text ?? '' };
        break;
      case 'ask':
        candidate = card.op;
        break;
    }
    const parsed = Op.safeParse(candidate);
    if (!parsed.success) {
      const message = parsed.error.issues
        .map((issue) => `${issue.path.join('.') || 'value'}: ${issue.message}`)
        .join('; ');
      updateCard(card.id, { editError: message });
      return;
    }
    updateCard(card.id, {
      op: parsed.data,
      editing: false,
      draft: undefined,
      editError: undefined,
      status: 'pending',
      result: undefined,
    });
  }

  function reject(card: Card): void {
    updateCard(card.id, { status: 'rejected', editing: false, draft: undefined, editError: undefined });
  }

  async function acceptSuggestion(card: Card): Promise<void> {
    if (card.op.op !== 'suggest_signal') return;
    try {
      await navigator.clipboard.writeText(card.op.text);
      updateCard(card.id, { status: 'copied' });
    } catch {
      setActionError('Could not copy. Select the SIGNAL text and copy it.');
    }
  }

  async function accept(card: Card): Promise<void> {
    if (!sort || busy) return;
    if (card.op.op === 'suggest_signal') {
      await acceptSuggestion(card);
      return;
    }
    if (!isWriteOp(card.op)) return;
    setBusy(true);
    setActionError(null);
    try {
      const [outcome] = await applyAccepted([card.op], {
        inboxPath: sort.inboxPath,
        captureLines: sort.captureLines,
      });
      if (outcome) updateCard(card.id, { result: outcome, status: outcome.ok ? 'applied' : 'pending' });
    } catch (err) {
      setActionError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  async function acceptAll(): Promise<void> {
    if (!sort || busy) return;
    const eligible = cards.filter(
      (card) => card.status === 'pending' && isWriteOp(card.op) && (opConfidence(card.op) ?? 0) >= 0.85,
    );
    if (eligible.length === 0) return;
    setBusy(true);
    setActionError(null);
    try {
      const outcomes = await applyAccepted(eligible.map((card) => card.op), {
        inboxPath: sort.inboxPath,
        captureLines: sort.captureLines,
      });
      setCards((prev) =>
        prev.map((card) => {
          const index = eligible.findIndex((entry) => entry.id === card.id);
          if (index < 0) return card;
          const outcome = outcomes[index];
          return outcome ? { ...card, result: outcome, status: outcome.ok ? 'applied' : 'pending' } : card;
        }),
      );
    } catch (err) {
      setActionError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  async function answer(card: Card): Promise<void> {
    if (!sort || busy) return;
    const text = (card.answer ?? '').trim();
    if (!text) return;
    setBusy(true);
    setActionError(null);
    try {
      const time = localTime(new Date(), cfg.time_zone);
      const device = useSession.getState().conn?.device ?? 'device';
      await updateFile(sort.inboxPath, (current) => appendCapture(current, { time, kind: 'text', device, text }));
      updateCard(card.id, { status: 'answered' });
    } catch (err) {
      setActionError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  function editLabels(card: Card): Record<string, string> {
    const labels: Record<string, string> = {};
    const lines = describeOp(card.op, lists).lines;
    const keys =
      card.op.op === 'update_row'
        ? Object.keys(card.op.set)
        : card.op.op === 'add_row' || card.op.op === 'add_task'
          ? Object.keys(card.op.values)
          : [];
    keys.forEach((key, index) => {
      labels[key] = lines[index]?.label ?? humanize(key);
    });
    return labels;
  }

  function renderEditFields(card: Card) {
    const draft = card.draft ?? {};
    if (card.op.op === 'append_note') {
      return (
        <TextArea
          label="NOTE TEXT"
          rows={6}
          value={draft.markdown ?? ''}
          onChange={(event) => changeDraft(card.id, 'markdown', event.currentTarget.value)}
        />
      );
    }
    if (card.op.op === 'suggest_signal') {
      return (
        <TextInput
          label="SIGNAL TEXT"
          maxLength={200}
          value={draft.text ?? ''}
          onChange={(event) => changeDraft(card.id, 'text', event.currentTarget.value)}
        />
      );
    }
    const labels = editLabels(card);
    return (
      <>
        {Object.keys(draft).map((key) => (
          <TextInput
            key={key}
            label={labels[key] ?? humanize(key)}
            value={draft[key] ?? ''}
            onChange={(event) => changeDraft(card.id, key, event.currentTarget.value)}
          />
        ))}
      </>
    );
  }

  function renderCardBody(card: Card) {
    if (card.editing) {
      return (
        <div className="ai-card__fields">
          {renderEditFields(card)}
          {card.editError ? <p className="ai-card__error">{card.editError}</p> : null}
          <div className="ai-card__actions">
            <Button variant="primary" onClick={() => saveEdit(card)}>
              SAVE EDIT
            </Button>
            <Button onClick={() => cancelEdit(card)}>CANCEL</Button>
          </div>
        </div>
      );
    }

    if (card.status !== 'pending') {
      return (
        <div className="ai-card__result">
          <p className="ai-card__status">{statusText(card)}</p>
          {card.result?.dropped?.length ? (
            <p className="ai-card__hint">Ignored: {card.result.dropped.join(', ')}</p>
          ) : null}
        </div>
      );
    }

    if (card.op.op === 'ask') {
      return (
        <div className="ai-card__fields">
          <TextInput
            label="YOUR ANSWER"
            value={card.answer ?? ''}
            onChange={(event) => updateCard(card.id, { answer: event.currentTarget.value })}
          />
          <div className="ai-card__actions">
            <Button
              variant="primary"
              disabled={busy || !(card.answer ?? '').trim()}
              onClick={() => void answer(card)}
            >
              ADD ANSWER
            </Button>
            <Button disabled={busy} onClick={() => reject(card)}>
              REJECT
            </Button>
          </div>
        </div>
      );
    }

    return (
      <div className="ai-card__fields">
        {card.result && !card.result.ok ? (
          <p className="ai-card__error">{card.result.error ?? 'Could not apply this change.'}</p>
        ) : null}
        {card.result?.dropped?.length ? (
          <p className="ai-card__hint">Ignored: {card.result.dropped.join(', ')}</p>
        ) : null}
        <div className="ai-card__actions">
          <Button variant="primary" disabled={busy} onClick={() => void accept(card)}>
            ACCEPT
          </Button>
          <Button disabled={busy} onClick={() => startEdit(card)}>
            EDIT
          </Button>
          <Button disabled={busy} onClick={() => reject(card)}>
            REJECT
          </Button>
        </div>
      </div>
    );
  }

  function renderCard(card: Card) {
    const described = describeOp(card.op, lists);
    const confidence = opConfidence(card.op);
    const quotes = card.op.from
      .map((number) => captures.get(number))
      .filter((text): text is string => Boolean(text));

    return (
      <article className="ai-card" key={card.id}>
        <div className="ai-card__head">
          <h3 className="ai-card__title">{described.title}</h3>
          {confidence !== null ? (
            <div className="ai-card__conf">
              <span>{Math.round(confidence * 100)}%</span>
              <span className="ai-card__meter" aria-hidden="true">
                {confidenceBar(confidence)}
              </span>
            </div>
          ) : null}
        </div>
        <dl className="ai-card__lines">
          {described.lines.map((line, index) => (
            <div className="ai-card__line" key={`${line.label}:${index}`}>
              <dt className="ai-card__label">{line.label}</dt>
              <dd className="ai-card__value">{line.value}</dd>
            </div>
          ))}
        </dl>
        {'why' in card.op && card.op.why ? <p className="ai-card__why">{card.op.why}</p> : null}
        {quotes.length > 0 ? (
          <div className="ai-card__captures">
            {quotes.map((text, index) => (
              <blockquote className="ai-card__capture" key={index}>
                “{text}”
              </blockquote>
            ))}
          </div>
        ) : null}
        {renderCardBody(card)}
      </article>
    );
  }

  return (
    <Sheet open={open} title="SORT WITH AI" onClose={onClose}>
      <div className="ai-sort">
        {phase === 'sorting' ? <p className="ai-sort__hint">SORTING…</p> : null}

        {phase === 'error' && error ? (
          <div className="ai-sort__error">
            <p className="ai-sort__message" role="alert">
              {error.message}
            </p>
            {error.kind === 'format' && error.raw ? (
              <details className="ai-sort__context">
                <summary>RAW ANSWER</summary>
                <pre className="ai-sort__pre">{error.raw}</pre>
              </details>
            ) : null}
            <div className="ai-sort__actions">
              {error.kind === 'key' ? (
                <Button
                  variant="primary"
                  onClick={() => {
                    onClose();
                    navigate('/settings');
                  }}
                >
                  OPEN SETTINGS
                </Button>
              ) : null}
              <Button onClick={() => setNonce((value) => value + 1)}>TRY AGAIN</Button>
              <Button onClick={onClose}>CLOSE</Button>
            </div>
          </div>
        ) : null}

        {phase === 'ready' && sort ? (
          <>
            {cards.length === 0 ? (
              <p className="ai-sort__hint">All sorted.</p>
            ) : (
              <>
                <div className="ai-sort__toolbar">
                  <Button variant="primary" disabled={busy || eligibleCount === 0} onClick={() => void acceptAll()}>
                    ACCEPT ALL ≥ 85%
                  </Button>
                </div>
                {actionError ? (
                  <p className="ai-sort__message" role="alert">
                    {actionError}
                  </p>
                ) : null}
                <div className="ai-sort__cards">{cards.map(renderCard)}</div>
              </>
            )}

            <div className="ai-sort__footer">
              <dl className="ai-sort__meter">
                <div>
                  <dt>IN</dt>
                  <dd>{sort.usage.promptTokens}</dd>
                </div>
                <div>
                  <dt>OUT</dt>
                  <dd>{sort.usage.completionTokens}</dd>
                </div>
                <div>
                  <dt>CACHED</dt>
                  <dd>{sort.usage.cachedTokens}</dd>
                </div>
                <div>
                  <dt>COST</dt>
                  <dd>{formatCost(sort.cost)}</dd>
                </div>
                <div>
                  <dt>MODEL</dt>
                  <dd>{sort.model || '—'}</dd>
                </div>
              </dl>
              <details className="ai-sort__context">
                <summary>CONTEXT SENT</summary>
                <pre className="ai-sort__pre">{sort.contextSent}</pre>
              </details>
            </div>
          </>
        ) : null}
      </div>
    </Sheet>
  );
}

export default SortSheet;
