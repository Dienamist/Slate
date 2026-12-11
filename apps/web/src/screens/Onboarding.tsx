import { Button, Card, Select, TextInput } from '@slate/ui';
import { useState, type FormEvent } from 'react';
import { useSession } from '../data/session';
import './screens.css';

const DEVICES = ['ipad', 'imac', 'laptop', 'phone', 'other'];

/** First run: connect a private notes repo, then set the passcode that seals the token (SPEC §11). */
export function Onboarding() {
  const connect = useSession((s) => s.connect);
  const [step, setStep] = useState<1 | 2>(1);
  const [owner, setOwner] = useState('');
  const [repo, setRepo] = useState('slate-notes');
  const [token, setToken] = useState('');
  const [passcode, setPasscode] = useState('');
  const [confirm, setConfirm] = useState('');
  const [device, setDevice] = useState('ipad');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function next(): void {
    setError('');
    if (!owner.trim() || !repo.trim() || !token.trim()) {
      setError('Owner, repository and token are required.');
      return;
    }
    setStep(2);
  }

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setError('');
    if (passcode.length < 4) {
      setError('Passcode must be at least 4 characters.');
      return;
    }
    if (passcode !== confirm) {
      setError('Passcodes do not match.');
      return;
    }
    setBusy(true);
    try {
      await connect({ owner, repo, token, passcode, device });
      setToken('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="sc-screen">
      <p className="sc-brand">SLATE</p>
      <div className="sc-card">
        <Card
          kicker={step === 1 ? 'STEP 1 OF 2' : 'STEP 2 OF 2'}
          title={step === 1 ? 'CONNECT YOUR NOTES REPO' : 'LOCK IT'}
        >
          {step === 1 ? (
            <form
              className="sc-form"
              onSubmit={(event) => {
                event.preventDefault();
                next();
              }}
            >
              <TextInput
                label="OWNER"
                value={owner}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="your-github-username"
                onChange={(event) => setOwner(event.currentTarget.value)}
              />
              <TextInput
                label="REPOSITORY"
                value={repo}
                autoCapitalize="none"
                spellCheck={false}
                onChange={(event) => setRepo(event.currentTarget.value)}
              />
              <TextInput
                label="TOKEN"
                type="password"
                value={token}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => setToken(event.currentTarget.value)}
              />
              <p className="sc-hint">
                Create a fine-grained token at{' '}
                <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">
                  github.com/settings/personal-access-tokens/new
                </a>
                . Repository access: Only select repositories → your notes repo. Permissions: Contents Read and
                write (Metadata read is automatic).
              </p>
              {error ? (
                <p className="sc-error" role="alert">
                  {error}
                </p>
              ) : null}
              <div className="sc-actions sc-actions--end">
                <Button type="submit" variant="primary">
                  CONTINUE
                </Button>
              </div>
            </form>
          ) : (
            <form className="sc-form" onSubmit={(event) => void submit(event)}>
              <TextInput
                label="PASSCODE"
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                minLength={4}
                value={passcode}
                onChange={(event) => setPasscode(event.currentTarget.value)}
              />
              <TextInput
                label="CONFIRM"
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                minLength={4}
                value={confirm}
                onChange={(event) => setConfirm(event.currentTarget.value)}
              />
              <Select label="DEVICE NAME" value={device} options={DEVICES} onChange={setDevice} />
              {error ? (
                <p className="sc-error" role="alert">
                  {error}
                </p>
              ) : null}
              <div className="sc-actions">
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setError('');
                    setStep(1);
                  }}
                >
                  BACK
                </Button>
                <Button type="submit" variant="primary" disabled={busy}>
                  {busy ? 'CONNECTING…' : 'CONNECT'}
                </Button>
              </div>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}
