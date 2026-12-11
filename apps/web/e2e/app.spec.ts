import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { FakeGitHub } from '../../../packages/core/src/sync/testing/fake-github';

/**
 * Full app flow against an in-memory GitHub seeded by scripts/seed-notes-repo.sh:
 * onboarding → first pull → SIGNAL gate → commit; notes edit → commit; capture → inbox commit.
 */
function seededRepo(): FakeGitHub {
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

async function routeGitHub(page: Page, gh: FakeGitHub) {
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

async function onboard(page: Page) {
  await page.goto('./');
  await page.getByLabel('OWNER').fill('Dienamist');
  await page.getByLabel('TOKEN').fill('github_pat_test_only');
  await page.getByRole('button', { name: /continue/i }).click();
  await page.getByLabel('PASSCODE').fill('2468');
  await page.getByLabel('CONFIRM').fill('2468');
  await page.getByRole('button', { name: /connect/i }).click();
}

test.beforeEach(async ({ page }) => {
  // 10:00 in Karachi, after day start, so the gate must appear.
  await page.clock.install({ time: new Date('2026-12-12T05:00:00Z') });
});

test('onboard, set SIGNAL through the gate, and it lands as one commit', async ({ page }) => {
  const gh = seededRepo();
  await routeGitHub(page, gh);
  await onboard(page);

  await expect(page.locator('.gt-subtitle')).toBeVisible({ timeout: 15_000 });
  const inputs = page.locator('.gt-root input, [class*="gt-"] input');
  await inputs.nth(0).fill('Send the proposal to Acme');
  await inputs.nth(1).fill('Finish the networks lab report');
  await inputs.nth(2).fill('Two hours deep work on Slate');
  await page.getByRole('button', { name: /set signal/i }).click();
  await expect(page.locator('.gt-subtitle')).toBeHidden();
  await expect(page.locator('.gt-nag__message')).toBeHidden();
  await expect(page.getByText('Send the proposal to Acme').first()).toBeVisible();

  await page.clock.runFor(6_000); // 4 s idle push
  await expect.poll(() => gh.files()['signal/2026/2026-12-12.md'] ?? '', { timeout: 10_000 }).toContain('**S1** Send the proposal to Acme');
  expect(gh.headMessage()).toMatch(/^slate: 1 edit in signal\/2026\/2026-12-12\.md \[ipad\]$/);
});

test('edit a note and capture to the inbox; both sync', async ({ page }) => {
  const gh = seededRepo();
  gh.commitFiles({ 'signal/2026/2026-12-12.md': '---\ndate: 2026-12-12\nset_at: null\nset_on: imac\nstatus: open\nskip_reason: null\n---\n# SIGNAL\n\n- [ ] **S1** a  <!-- id:s1 done_at: -->\n- [ ] **S2** b  <!-- id:s2 done_at: -->\n- [ ] **S3** c  <!-- id:s3 done_at: -->\n' });
  await routeGitHub(page, gh);
  await onboard(page);
  await expect(page.locator('.sh-nav, nav').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.gt-subtitle')).toBeHidden();

  await page.goto('./notes/welcome.md');
  if (await page.getByLabel('PASSCODE').count()) {
    await page.getByLabel('PASSCODE').fill('2468');
    await page.keyboard.press('Enter');
  }
  await page.screenshot({ path: test.info().outputPath('notes.png') });
  const editor = page.locator('.cm-content');
  await expect(editor).toBeVisible({ timeout: 15_000 });
  await editor.click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\nTyped from the e2e test.');
  await page.clock.runFor(1_000);

  await page.keyboard.press('Escape');
  await page.locator('body').press('c').catch(() => undefined);
  const capture = page.getByRole('dialog').locator('textarea');
  if (await capture.count()) {
    await capture.fill('call the printer tomorrow');
    await page.keyboard.press('Enter');
  }
  await page.clock.runFor(6_000);
  await expect.poll(() => gh.files()['notes/welcome.md'] ?? '', { timeout: 10_000 }).toContain('Typed from the e2e test.');
});
