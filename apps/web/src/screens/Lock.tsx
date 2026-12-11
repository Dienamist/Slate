import { APP_NAME, WrongPasscodeError } from '@slate/core';
import { Button, Card, Modal, TextInput } from '@slate/ui';
import { useState, type FormEvent } from 'react';
import { useSession } from '../data/session';
import './screens.css';

/** Passcode lock (SPEC §11). The encrypted token is unsealed on unlock; a wrong passcode stays put. */
export function Lock() {
  const unlock = useSession((s) => s.unlock);
  const disconnect = useSession((s) => s.disconnect);
  const conn = useSession((s) => s.conn);
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!passcode) return;
    setError('');
    setBusy(true);
    try {
      await unlock(passcode);
    } catch (err) {
      if (err instanceof WrongPasscodeError) setError('Wrong passcode.');
      else setError(err instanceof Error ? err.message : String(err));
      setPasscode('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="sc-screen">
      <p className="sc-brand">{APP_NAME.toUpperCase()}</p>
      <div className="sc-card">
        <Card kicker="LOCKED" title="ENTER PASSCODE">
          <form className="sc-form" onSubmit={(event) => void submit(event)}>
            <TextInput
              label="PASSCODE"
              type="password"
              inputMode="numeric"
              autoComplete="current-password"
              autoFocus
              value={passcode}
              onChange={(event) => setPasscode(event.currentTarget.value)}
            />
            {error ? (
              <p className="sc-error" role="alert">
                {error}
              </p>
            ) : null}
            <Button type="submit" variant="primary" disabled={busy || passcode === ''}>
              {busy ? 'UNLOCKING…' : 'UNLOCK'}
            </Button>
          </form>
          <div className="sc-forgot">
            <button type="button" className="sc-link" onClick={() => setForgot(true)}>
              FORGOT PASSCODE?
            </button>
          </div>
          {conn ? (
            <p className="sc-hint">
              {conn.owner}/{conn.repo} · {conn.device}
            </p>
          ) : null}
        </Card>
      </div>

      <Modal open={forgot} title="FORGOT PASSCODE?" onClose={() => setForgot(false)}>
        <p className="sc-hint">
          This device will forget its cached notes and its encrypted passcode. Your notes on GitHub are safe.
          Reconnect with a token and set a new passcode.
        </p>
        <div className="sc-actions sc-actions--end">
          <Button onClick={() => setForgot(false)}>CANCEL</Button>
          <Button variant="primary" onClick={() => void disconnect()}>
            DISCONNECT
          </Button>
        </div>
      </Modal>
    </div>
  );
}
