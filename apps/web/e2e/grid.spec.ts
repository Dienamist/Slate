import { expect, test, type Page } from '@playwright/test';
import { onboard, routeGitHub, seededRepo } from './helpers';

async function open(page: Page, section: string) {
  await page.getByRole('link', { name: new RegExp(`^${section}$`, 'i') }).or(page.getByRole('button', { name: new RegExp(`^${section}$`, 'i') })).first().click();
}

/** Regression: typing into the grid's new-row line used to crash the whole app (stale React event). */
test('fill table rows by typing, edit a cell, and it syncs without crashing', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.clock.install({ time: new Date('2026-12-12T05:00:00Z') });
  const gh = seededRepo();
  await routeGitHub(page, gh);
  await onboard(page);
  await page.locator('.gt-subtitle').waitFor({ timeout: 15_000 });
  const inputs = page.locator('[class*="gt-"] input');
  for (let i = 0; i < 3; i += 1) await inputs.nth(i).fill(`item ${i}`);
  await page.getByRole('button', { name: /set signal/i }).click();

  await open(page, 'tasks');
  const title = page.getByPlaceholder('Title');
  await title.click();
  await page.keyboard.type('Typed into the table', { delay: 10 });
  await page.keyboard.press('Enter');
  await expect(page.locator('.gr-cell').filter({ hasText: 'Typed into the table' })).toBeVisible();

  await page.locator('.gr-cell').filter({ hasText: 'Typed into the table' }).dblclick();
  await page.keyboard.press('End');
  await page.keyboard.type(' (edited)');
  await page.keyboard.press('Enter');
  await expect(page.locator('.gr-cell').filter({ hasText: 'Typed into the table (edited)' })).toBeVisible();

  // Rapid entry: the entry line keeps focus after Enter, so rows can be typed one after another.
  await page.getByPlaceholder('Title').click();
  for (const t of ['Row A', 'Row B', 'Row C']) {
    await page.keyboard.type(t, { delay: 5 });
    await page.keyboard.press('Enter');
    await expect(page.locator('.gr-cell').filter({ hasText: t })).toBeVisible();
  }
  // + ADD ROW opens a blank row for editing.
  await page.getByRole('button', { name: '+ ADD ROW' }).click();
  await expect(page.locator('.gr-body .gr-cell input:focus')).toBeVisible();
  await page.keyboard.type('From the button');
  await page.keyboard.press('Enter');
  await expect(page.locator('.gr-cell').filter({ hasText: 'From the button' })).toBeVisible();

  // Every Deadlines column (8) is visible at once on an iPad in landscape.
  await open(page, 'school');
  await page.getByRole('button', { name: /^deadlines$/i }).click();
  const fit = await page.evaluate(() => {
    const s = document.querySelector('.gr-scroll') as HTMLElement;
    return { client: s.clientWidth, scroll: s.scrollWidth, heads: s.querySelectorAll('.gr-cell--head').length };
  });
  expect(fit.heads).toBe(8);
  expect(fit.scroll).toBeLessThanOrEqual(fit.client + 1);

  await open(page, 'business');
  const name = page.getByPlaceholder('Name');
  await name.click();
  await page.keyboard.type('Acme Ltd', { delay: 10 });
  await page.keyboard.press('Enter');
  await expect(page.locator('.gr-cell').filter({ hasText: 'Acme Ltd' })).toBeVisible();

  await expect.poll(() => gh.files()['tasks/tasks.md'] ?? '', { timeout: 20_000 }).toContain('Typed into the table (edited)');
  for (const t of ['Row A', 'Row B', 'Row C', 'From the button']) {
    await expect.poll(() => gh.files()['tasks/tasks.md'] ?? '', { timeout: 20_000 }).toContain(t);
  }
  await expect.poll(() => gh.files()['business/clients.md'] ?? '', { timeout: 20_000 }).toContain('Acme Ltd');
  expect(errors).toEqual([]);
});
