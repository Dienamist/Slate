import { Button, sound, TextInput } from '@slate/ui';
import { useState } from 'react';
import { removeSecret, setSecret, useSecret, type SecretName } from '../../data/secrets';

/**
 * Enter, replace or remove a device key (AI, voice). The key is sealed with the passcode, which is
 * asked for here because the app never keeps the passcode itself. The key is never shown again.
 */
export function SecretField({ name, label, hint }: { name: SecretName; label: string; hint?: string }) {
  const { stored, available } = useSecret(name);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await setSecret(name, value, passcode);
      sound.play('button');
      setValue('');
      setPasscode('');
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the key.');
    } finally {
      setBusy(false);
    }
  }

  const status = stored ? (available ? 'Saved on this device' : 'Saved, unlock to use') : 'Not set';

  return (
    <div className="st-stack st-secret">
      <div className="st-row">
        <span className="st-label">{label}</span>
        <span className="st-secret__status" data-set={stored ? 'yes' : 'no'}>
          {status}
        </span>
      </div>
      {hint ? <p className="st-hint">{hint}</p> : null}
      {editing ? (
        <form
          className="st-stack"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <TextInput
            label="KEY"
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={value}
            onChange={(event) => setValue(event.currentTarget.value)}
          />
          <TextInput
            label="YOUR PASSCODE"
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
            value={passcode}
            onChange={(event) => setPasscode(event.currentTarget.value)}
          />
          {error ? (
            <p className="st-hint st-secret__error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="st-actions">
            <Button type="submit" variant="primary" disabled={busy || value.trim() === '' || passcode === ''}>
              {busy ? 'SAVING…' : 'SAVE KEY'}
            </Button>
            <Button type="button" onClick={() => setEditing(false)}>
              CANCEL
            </Button>
          </div>
        </form>
      ) : (
        <div className="st-actions">
          <Button onClick={() => setEditing(true)}>{stored ? 'REPLACE KEY' : 'ADD KEY'}</Button>
          {stored ? (
            <Button
              onClick={() => {
                void removeSecret(name);
                sound.play('button');
              }}
            >
              REMOVE
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}
