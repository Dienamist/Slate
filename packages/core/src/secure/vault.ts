/**
 * Device secret vault (SPEC §11). Secrets are sealed with AES-GCM-256 under a key
 * derived from the app passcode with PBKDF2-SHA-256 (310,000 iterations).
 * Claude Code owns this file personally. Never log plaintext or the passcode.
 */
export interface SealedSecret {
  v: 1;
  kdf: 'PBKDF2-SHA256';
  iter: number;
  salt: string; // base64
  iv: string; // base64
  ct: string; // base64 (ciphertext + GCM tag)
}

export const PBKDF2_ITERATIONS = 310_000;

const te = new TextEncoder();
const td = new TextDecoder();

function b64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function unb64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveKey(passcode: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', te.encode(passcode.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, material, { name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
}

export async function seal(plaintext: string, passcode: string, iterations = PBKDF2_ITERATIONS): Promise<SealedSecret> {
  if (passcode.length < 4) throw new Error('Passcode must be at least 4 characters.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passcode, salt, iterations);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, te.encode(plaintext)));
  return { v: 1, kdf: 'PBKDF2-SHA256', iter: iterations, salt: b64(salt), iv: b64(iv), ct: b64(ct) };
}

export class WrongPasscodeError extends Error {
  constructor() {
    super('Wrong passcode.');
    this.name = 'WrongPasscodeError';
  }
}

export async function unseal(sealed: SealedSecret, passcode: string): Promise<string> {
  if (sealed.v !== 1 || sealed.kdf !== 'PBKDF2-SHA256') throw new Error('Unsupported vault format.');
  const key = await deriveKey(passcode, unb64(sealed.salt), sealed.iter);
  try {
    return td.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(sealed.iv) }, key, unb64(sealed.ct)));
  } catch {
    throw new WrongPasscodeError();
  }
}

/** Random URL-safe token (device relay tokens, pairing codes use their own alphabet). */
export function randomToken(bytes = 32): string {
  return b64(crypto.getRandomValues(new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
