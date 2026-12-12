import { appendCapture, DEFAULT_CONFIG, inboxPath } from '@slate/core';
import { Button, localHHMM, Modal, sound, TextArea, Toast } from '@slate/ui';
import { useEffect, useState } from 'react';
import { useSession, writeFile } from '../data/session';
import { MicButton } from '../voice/MicButton';

const TZ = DEFAULT_CONFIG.time_zone;

function today(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
}

/** Global capture (SPEC §5.7): one box, saved straight to today's inbox. It never asks where it goes. */
export function Capture({ open, onClose }: { open: boolean; onClose(): void }) {
  const conn = useSession((s) => s.conn);
  const [text, setText] = useState('');
  const [fromVoice, setFromVoice] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setText('');
      setFromVoice(false);
    }
  }, [open]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 2200);
    return () => window.clearTimeout(id);
  }, [toast]);

  function addVoice(spoken: string): void {
    const value = spoken.trim();
    if (!value) return;
    setFromVoice(true);
    setText((prev) => (prev.trim() === '' ? value : `${prev.trimEnd()} ${value}`));
  }

  async function save(): Promise<void> {
    const value = text.trim();
    if (!value) return;
    const path = inboxPath(today());
    try {
      const engine = useSession.getState().engine;
      const current = engine ? await engine.read(path) : null;
      const next = appendCapture(current, {
        time: localHHMM(new Date(), TZ),
        kind: fromVoice ? 'voice' : 'text',
        device: conn?.device ?? 'device',
        text: value,
      });
      await writeFile(path, next);
      sound.play('button');
      setText('');
      setFromVoice(false);
      setToast('Captured');
      onClose();
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Could not capture.');
    }
  }

  return (
    <>
      <Modal open={open} title="CAPTURE" onClose={onClose}>
        <TextArea
          autoFocus
          rows={4}
          aria-label="Capture"
          placeholder="Write it down…"
          value={text}
          onChange={(event) => setText(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              void save();
            } else if (event.key === 'Escape') {
              event.preventDefault();
              onClose();
            }
          }}
        />
        <div className="sh-capture__actions">
          <MicButton onText={addVoice} />
          <Button variant="primary" onClick={() => void save()} disabled={text.trim() === ''}>
            SAVE
          </Button>
        </div>
      </Modal>
      {toast ? <Toast message={toast} onClose={() => setToast(null)} /> : null}
    </>
  );
}
