import { describe, expect, it } from 'vitest';
import { seal, unseal, WrongPasscodeError } from './vault';

describe('vault', () => {
  it('round-trips a secret and never stores plaintext', async () => {
    const s = await seal('github_pat_EXAMPLE', '2468', 1000);
    expect(JSON.stringify(s)).not.toContain('github_pat_EXAMPLE');
    expect(await unseal(s, '2468')).toBe('github_pat_EXAMPLE');
  });

  it('rejects a wrong passcode', async () => {
    const s = await seal('secret', '2468', 1000);
    await expect(unseal(s, '1357')).rejects.toBeInstanceOf(WrongPasscodeError);
  });

  it('uses a fresh salt and IV every time', async () => {
    const a = await seal('same', '2468', 1000);
    const b = await seal('same', '2468', 1000);
    expect(a.salt).not.toBe(b.salt);
    expect(a.iv).not.toBe(b.iv);
    expect(a.ct).not.toBe(b.ct);
  });

  it('defaults to 310k iterations', async () => {
    const s = await seal('x', '2468');
    expect(s.iter).toBe(310_000);
  });
});
