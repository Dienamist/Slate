import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import type { Page } from '@playwright/test';
import { FakeGitHub } from '../../../packages/core/src/sync/testing/fake-github';

export function seededRepo(): FakeGitHub {
  const dir = mkdtempSync(join(tmpdir(), 'slate-seed-'));
  execFileSync('bash', [join(import.meta.dirname, '../../../scripts/seed-notes-repo.sh'), dir], { stdio: 'ignore' });
  const files: Record<string, string> = {};
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else files[relative(dir, p)] = readFileSync(p, 'utf8');
    }
  };
  walk(dir);
  const gh = new FakeGitHub('Dienamist', 'slate-notes', 'main');
  gh.commitFiles(files, 'slate: seed data layout [setup]');
  return gh;
}

export async function routeGitHub(page: Page, gh: FakeGitHub) {
  await page.route('https://api.github.com/**', async (route) => {
    const req = route.request();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'ETag, x-ratelimit-remaining, x-ratelimit-limit, x-ratelimit-reset' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const res = await gh.fetch(req.url(), { method: req.method(), headers: req.headers(), body: req.postData() ?? undefined });
    const headers: Record<string, string> = { ...cors };
    res.headers.forEach((v, k) => (headers[k] = v));
    await route.fulfill({ status: res.status, headers, body: res.status === 304 ? '' : await res.text() });
  });
}

export async function onboard(page: Page) {
  await page.goto('./');
  await page.getByLabel('OWNER').fill('Dienamist');
  await page.getByLabel('TOKEN').fill('github_pat_test_only');
  await page.getByRole('button', { name: /continue/i }).click();
  await page.getByLabel('PASSCODE').fill('2468');
  await page.getByLabel('CONFIRM').fill('2468');
  await page.getByRole('button', { name: /connect/i }).click();
}

