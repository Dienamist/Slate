import { Button } from '@slate/ui';
import { useEffect, useRef, useState } from 'react';
import { getSecret, useSecret } from '../data/secrets';
import type { DictationSession } from './deepgram';
import './voice.css';

const MISSING =
  'Add a Deepgram key in Settings \u2192 Voice.';
const CLICK_MS = 250;

/**
 * Hold-to-talk mic for Capture (SPEC §9). A quick click toggles listening; a hold talks while
 * pressed. The Deepgram client is imported on first press so the initial bundle stays small.
 */
export function MicButton({ onText }: { onText(text: string): void }) {
  const { available } = useSecret('deepgram');
  const [listening, setListening] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [finalText, setFinalText] = useState('');
  const [interim, setInterim] = useState('');
  const [hint, setHint] = useState<string | null>(null);

  const session = useRef<DictationSession | null>(null);
  const starting = useRef(false);
  const stopAfterStart = useRef(false);
  const pressAt = useRef<number | null>(null);
  const wasListening = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      session.current?.cancel();
      session.current = null;
    };
  }, []);

  function reset(): void {
    setListening(false);
    setConnecting(false);
    setFinalText('');
    setInterim('');
  }

  function finish(text: string): void {
    reset();
    const trimmed = text.trim();
    if (trimmed) onText(trimmed);
  }

  function begin(): void {
    if (!available || getSecret('deepgram') === null) {
      setHint(MISSING);
      return;
    }
    if (starting.current || session.current) return;
    const key = getSecret('deepgram');
    if (!key) {
      setHint(MISSING);
      return;
    }
    setHint(null);
    setFinalText('');
    setInterim('');
    setConnecting(true);
    setListening(true);
    starting.current = true;
    stopAfterStart.current = false;

    void (async () => {
      try {
        const dg = await import('./deepgram');
        const next = await dg.startDictation({
          key,
          lang: dg.loadVoiceLang(),
          onUpdate: (final, live) => {
            if (!mounted.current) return;
            setFinalText(final);
            setInterim(live);
          },
          onError: (message) => {
            if (mounted.current) setHint(message);
          },
        });
        starting.current = false;
        if (!mounted.current) {
          next.cancel();
        } else if (stopAfterStart.current) {
          stopAfterStart.current = false;
          const text = await next.stop();
          if (mounted.current) finish(text);
        } else {
          session.current = next;
          setConnecting(false);
        }
      } catch (err) {
        starting.current = false;
        stopAfterStart.current = false;
        if (!mounted.current) return;
        setHint(err instanceof Error ? err.message : 'Voice typing failed.');
        reset();
      }
    })();
  }

  function end(): void {
    if (starting.current) {
      stopAfterStart.current = true;
      return;
    }
    const current = session.current;
    if (!current) {
      reset();
      return;
    }
    session.current = null;
    void current
      .stop()
      .then((text) => {
        if (mounted.current) finish(text);
      })
      .catch(() => {
        if (mounted.current) reset();
      });
  }

  function press(event: React.PointerEvent<HTMLButtonElement>): void {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    wasListening.current = session.current !== null || starting.current;
    pressAt.current = Date.now();
    if (!wasListening.current) begin();
  }

  function release(event: React.PointerEvent<HTMLButtonElement>): void {
    event.preventDefault();
    const at = pressAt.current;
    pressAt.current = null;
    if (at === null) return;
    const held = Date.now() - at;
    if (held < CLICK_MS) {
      if (wasListening.current) end();
    } else {
      end();
    }
  }

  function abortPress(event: React.PointerEvent<HTMLButtonElement>): void {
    event.preventDefault();
    if (pressAt.current === null) return;
    pressAt.current = null;
    end();
  }

  function key(event: React.KeyboardEvent<HTMLButtonElement>): void {
    if (event.key !== ' ' && event.key !== 'Enter' && event.key !== 'Spacebar') return;
    event.preventDefault();
    if (event.repeat) return;
    if (session.current || starting.current) end();
    else begin();
  }

  const live = [finalText, interim].filter(Boolean);

  return (
    <div className="vc-mic">
      <Button
        className={available ? undefined : 'vc-mic__btn--off'}
        pressed={listening}
        aria-disabled={!available}
        aria-label="Voice typing"
        onPointerDown={press}
        onPointerUp={release}
        onPointerCancel={abortPress}
        onPointerLeave={abortPress}
        onKeyDown={key}
      >
        {listening ? 'STOP' : 'MIC'}
      </Button>
      {listening ? (
        <p className="vc-mic__live" aria-live="polite">
          <span className="vc-mic__state">LISTENING…</span>
          {finalText ? <span className="vc-mic__final">{finalText}</span> : null}
          {interim ? <span className="vc-mic__interim">{interim}</span> : null}
          {live.length === 0 && connecting ? <span className="vc-mic__interim">…</span> : null}
        </p>
      ) : null}
      {hint ? (
        <p className="vc-mic__hint" role="status">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
