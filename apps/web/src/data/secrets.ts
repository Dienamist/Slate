import { seal, unseal, type SealedSecret } from '@slate/core';
import { create } from 'zustand';
import { kvGet, kvSet, type Connection } from './db';

/**
 * Device secrets (AI and voice keys), sealed with the passcode exactly like the GitHub token
 * (AES-GCM, PBKDF2 310k). Plaintext lives only in memory while unlocked: filled by
 * `unlockSecrets(passcode)` from session.unlock, wiped by `lockSecrets()` on lock.
 * Keys never go into the notes repo, logs or URLs (SPEC §11).
 */
export type SecretName = 'ai' | 'deepgram';

const KV = 'secrets';
type Sealed = Partial<Record<SecretName, SealedSecret>>;

interface SecretsState {
  /** Names of secrets stored on this device (sealed), known even while locked. */
  stored: SecretName[];
  /** Bumped when a secret changes, so hooks re-read. */
  revision: number;
}

export const useSecrets = create<SecretsState>(() => ({ stored: [], revision: 0 }));

let plain = new Map<SecretName, string>();

async function loadSealed(): Promise<Sealed> {
  return (await kvGet<Sealed>(KV)) ?? {};
}

function publish(sealed: Sealed): void {
  useSecrets.setState((s) => ({ stored: Object.keys(sealed) as SecretName[], revision: s.revision + 1 }));
}

/** Called by session.unlock after the passcode opened the GitHub token. */
export async function unlockSecrets(passcode: string): Promise<void> {
  const sealed = await loadSealed();
  const next = new Map<SecretName, string>();
  for (const [name, box] of Object.entries(sealed) as Array<[SecretName, SealedSecret]>) {
    try {
      next.set(name, await unseal(box, passcode));
    } catch {
      // Sealed under an older passcode: treat as missing; the user re-enters it in Settings.
    }
  }
  plain = next;
  publish(sealed);
}

export function lockSecrets(): void {
  plain = new Map();
  useSecrets.setState((s) => ({ revision: s.revision + 1 }));
}

/** The key, while unlocked; null when missing or locked. */
export function getSecret(name: SecretName): string | null {
  return plain.get(name) ?? null;
}

export function useSecret(name: SecretName): { stored: boolean; available: boolean } {
  const stored = useSecrets((s) => s.stored.includes(name));
  useSecrets((s) => s.revision);
  return { stored, available: plain.has(name) };
}

export class WrongPasscodeForSecretError extends Error {
  constructor() {
    super('That passcode is not right.');
    this.name = 'WrongPasscodeForSecretError';
  }
}

/** Seal and store a key. The passcode is checked against the GitHub token first, so a typo can't lock the key away. */
export async function setSecret(name: SecretName, value: string, passcode: string): Promise<void> {
  const v = value.trim();
  if (!v) throw new Error('The key is empty.');
  const conn = await kvGet<Connection>('connection');
  if (!conn) throw new Error('Slate is not set up on this device.');
  try {
    await unseal(conn.token, passcode);
  } catch {
    throw new WrongPasscodeForSecretError();
  }
  const sealed = await loadSealed();
  sealed[name] = await seal(v, passcode);
  await kvSet(KV, sealed);
  plain.set(name, v);
  publish(sealed);
}

export async function removeSecret(name: SecretName): Promise<void> {
  const sealed = await loadSealed();
  delete sealed[name];
  await kvSet(KV, sealed);
  plain.delete(name);
  publish(sealed);
}
