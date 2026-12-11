import { hasConflictMarkers, mergeText, resolveConflicts } from '@slate/core';
import { Button, Modal } from '@slate/ui';
import type { EditorView } from '@codemirror/view';
import { useEffect, useRef, useState } from 'react';
import { useFile } from '../../data/hooks';
import { updateFile } from '../../data/session';
import { navigate } from '../../router';
import { createEditorView } from './editor';
import { HistorySheet } from './HistorySheet';
import { fileName, noteTitle } from './names';

export interface NotesEditorProps {
  path: string;
}

export function NotesEditor({ path }: NotesEditorProps) {
  const { content, loading, save } = useFile(path);
  /** Content the editor buffer was last in step with (the 3-way merge base). */
  const baseRef = useRef<string | null>(null);
  /** Save = atomic merge of the buffer against whatever the store holds now. */
  const saveRef = useRef(async (text: string) => {
    const base = baseRef.current;
    const stored = await updateFile(path, (cur) => (cur === null || cur === base ? text : mergeText(base ?? '', text, cur).text));
    baseRef.current = stored;
    return stored;
  });

  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const contentRef = useRef(content);
  contentRef.current = content;
  const dirtyRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveSeq = useRef(0);

  const [conflict, setConflict] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const loaded = !loading && content !== null;
  const missing = !loading && content === null;
  const title = content !== null ? noteTitle(content, path) : fileName(path);
  const conflictVisible = conflict || (content !== null && hasConflictMarkers(content));

  useEffect(() => {
    if (!loaded) return;
    const host = hostRef.current;
    if (!host) return;
    const doSave = saveRef.current;

    function scheduleSave(view: EditorView): void {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
      const seq = ++saveSeq.current;
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        if (viewRef.current !== view) return;
        const text = view.state.doc.toString();
        void saveRef.current(text).then(
          (stored) => {
            if (saveSeq.current !== seq) return;
            dirtyRef.current = false;
            if (stored !== null && stored !== view.state.doc.toString() && viewRef.current === view) {
              const anchor = Math.min(view.state.selection.main.anchor, stored.length);
              view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: stored }, selection: { anchor }, userEvent: 'external.sync' });
            }
          },
          () => undefined,
        );
      }, 500);
    }

    const view = createEditorView({
      parent: host,
      doc: contentRef.current ?? '',
      onUserChange: (next) => {
        dirtyRef.current = true;
        setConflict(hasConflictMarkers(next.state.doc.toString()));
        scheduleSave(next);
      },
    });
    viewRef.current = view;
    baseRef.current = contentRef.current;
    setConflict(hasConflictMarkers(view.state.doc.toString()));

    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (dirtyRef.current) {
        dirtyRef.current = false;
        saveSeq.current += 1;
        void doSave(view.state.doc.toString()).catch(() => undefined);
      }
      viewRef.current = null;
      view.destroy();
    };
  }, [loaded, path]);

  useEffect(() => {
    if (!loaded || content === null) return;
    const view = viewRef.current;
    if (!view) return;
    if (dirtyRef.current) return; // the pending save merges it in
    if (content === baseRef.current && view.state.doc.toString() === content) return;
    baseRef.current = content;
    if (view.state.doc.toString() === content) {
      setConflict(hasConflictMarkers(content));
      return;
    }
    const anchor = Math.min(view.state.selection.main.anchor, content.length);
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: content },
      selection: { anchor },
      userEvent: 'external.sync',
    });
    setConflict(hasConflictMarkers(content));
  }, [content, loaded]);

  function cancelSave(): void {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    dirtyRef.current = false;
    saveSeq.current += 1;
  }

  function applyContent(next: string): void {
    const view = viewRef.current;
    if (!view) return;
    cancelSave();
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: next },
      userEvent: 'external.restore',
    });
    setConflict(hasConflictMarkers(next));
    // Explicit choice (resolve / restore): overwrite, do not merge.
    baseRef.current = next;
    void save(next).catch(() => undefined);
  }

  function resolveConflict(side: 'mine' | 'theirs'): void {
    const view = viewRef.current;
    if (!view) return;
    applyContent(resolveConflicts(view.state.doc.toString(), side));
  }

  function handleDelete(): void {
    cancelSave();
    void save(null).then(
      () => navigate('/notes'),
      () => navigate('/notes'),
    );
  }

  return (
    <section className="nt">
      <div className="nt-editor-bar">
        <Button variant="ghost" onClick={() => navigate('/notes')}>
          ← BACK
        </Button>
        <h1 className="nt-editor-title">{title}</h1>
        <div className="nt-actions">
          <Button onClick={() => setHistoryOpen(true)}>HISTORY</Button>
          <Button variant="ghost" onClick={() => setDeleteOpen(true)}>
            DELETE
          </Button>
        </div>
      </div>

      {conflictVisible ? (
        <div className="nt-conflict" role="alert">
          <span className="nt-conflict-title">CONFLICT — this note was edited on two devices.</span>
          <div className="nt-conflict-actions">
            <Button onClick={() => resolveConflict('mine')}>KEEP MINE</Button>
            <Button onClick={() => resolveConflict('theirs')}>KEEP THEIRS</Button>
            <Button variant="ghost" onClick={() => viewRef.current?.focus()}>
              EDIT
            </Button>
          </div>
        </div>
      ) : null}

      {missing ? (
        <p className="nt-empty">This note no longer exists.</p>
      ) : loaded ? (
        <div className="nt-editor-body" ref={hostRef} aria-label="Note editor" />
      ) : (
        <p className="nt-note">LOADING…</p>
      )}

      <HistorySheet
        open={historyOpen}
        path={path}
        onClose={() => setHistoryOpen(false)}
        onRestore={(text) => {
          applyContent(text);
          setHistoryOpen(false);
        }}
      />

      <Modal open={deleteOpen} title="DELETE NOTE" onClose={() => setDeleteOpen(false)}>
        <div className="nt-form">
          <p className="nt-note">Delete “{title}”? The file is removed from the repo on the next sync.</p>
          <div className="nt-modal-actions">
            <Button variant="ghost" onClick={() => setDeleteOpen(false)}>
              CANCEL
            </Button>
            <Button onClick={handleDelete}>DELETE</Button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
