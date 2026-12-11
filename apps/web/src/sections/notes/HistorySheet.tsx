import { OfflineError } from '@slate/core';
import { Button, Sheet } from '@slate/ui';
import { useEffect, useRef, useState } from 'react';
import { useSession } from '../../data/session';

interface HistoryEntry {
  sha: string;
  message: string;
  date: string;
  author: string;
}

export interface HistorySheetProps {
  open: boolean;
  path: string;
  onClose(): void;
  onRestore(content: string): void;
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function firstLine(value: string): string {
  const [line] = value.split('\n');
  return line ?? value;
}

export function HistorySheet({ open, path, onClose, onRestore }: HistorySheetProps) {
  const engine = useSession((s) => s.engine);
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const previewSeq = useRef(0);

  useEffect(() => {
    if (!open) return;
    setEntries(null);
    setError(null);
    setSelected(null);
    setPreview(null);
    previewSeq.current += 1;
    if (!engine) {
      setError('History needs a connection.');
      return;
    }
    let live = true;
    setLoading(true);
    engine
      .history(path)
      .then((list) => {
        if (!live) return;
        setEntries(list);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!live) return;
        setLoading(false);
        setError(err instanceof OfflineError ? 'History needs a connection.' : 'Could not load history.');
      });
    return () => {
      live = false;
    };
  }, [open, path, engine]);

  function choose(sha: string): void {
    if (!engine) return;
    const seq = ++previewSeq.current;
    setSelected(sha);
    setPreview(null);
    setPreviewLoading(true);
    engine
      .readAt(path, sha)
      .then((text) => {
        if (previewSeq.current !== seq) return;
        setPreview(text);
        setPreviewLoading(false);
      })
      .catch(() => {
        if (previewSeq.current !== seq) return;
        setPreview(null);
        setPreviewLoading(false);
        setError('Could not load that version.');
      });
  }

  return (
    <Sheet open={open} title="HISTORY" side="right" onClose={onClose}>
      <div className="nt-history">
        {loading ? <p className="nt-note">LOADING…</p> : null}
        {error ? <p className="nt-note">{error}</p> : null}
        {entries && entries.length === 0 && !loading && !error ? <p className="nt-note">No history yet.</p> : null}
        {entries && entries.length > 0 ? (
          <ul className="nt-history-list">
            {entries.map((entry) => (
              <li key={entry.sha}>
                <button
                  type="button"
                  className="nt-history-item"
                  aria-pressed={selected === entry.sha}
                  onClick={() => choose(entry.sha)}
                >
                  <span className="nt-history-date">{formatDate(entry.date)}</span>
                  <span className="nt-history-msg">{firstLine(entry.message)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {selected ? (
          <div className="nt-history-view">
            {previewLoading ? <p className="nt-note">LOADING VERSION…</p> : null}
            {!previewLoading && preview === null ? (
              <p className="nt-note">This version did not include the note.</p>
            ) : null}
            {preview !== null ? <pre className="nt-history-preview">{preview}</pre> : null}
            <Button
              variant="primary"
              disabled={preview === null}
              onClick={() => {
                if (preview !== null) onRestore(preview);
              }}
            >
              RESTORE THIS VERSION
            </Button>
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}
