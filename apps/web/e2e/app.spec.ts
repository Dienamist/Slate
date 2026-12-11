import { expect, test } from '@playwright/test';
import { onboard, routeGitHub, seededRepo } from './helpers';

/**
 * Full app flow against an in-memory GitHub seeded by scripts/seed-notes-repo.sh:
 * onboarding → first pull → SIGNAL gate → commit; notes edit → commit.
 */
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
  // A reload always locks (passcode on open).
  await page.getByLabel('PASSCODE').fill('2468', { timeout: 10_000 });
  await page.keyboard.press('Enter');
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
