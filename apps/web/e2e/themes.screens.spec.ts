import { test } from '@playwright/test';
import { onboard, routeGitHub, seededRepo } from './helpers';

/** Review screenshots per theme (not assertions). Run with SCREENS=1. */
test.skip(!process.env.SCREENS, 'set SCREENS=1 to capture review screenshots');

for (const theme of ['paper', 'tokyo-night', 'catppuccin-latte', 'gruvbox']) {
  test(`theme ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.addInitScript((t) => localStorage.setItem('slate.appearance', JSON.stringify({ theme: t, font: 'grotesk', mono: false })), theme);
    await page.clock.install({ time: new Date('2026-12-12T05:00:00Z') });
    const gh = seededRepo();
    gh.commitFiles({
      'tasks/tasks.md': gh.files()['tasks/tasks.md']!.replace(/\n$/, '\n| t001 | Call the printer | Business | 2026-12-12T17:00 | P1 | Todo |  |\n| t002 | Renew domain | Business | 2026-12-10 | P2 | Todo |  |\n'),
    });
    await routeGitHub(page, gh);
    await onboard(page);
    await page.locator('.gt-subtitle').waitFor({ timeout: 15_000 });
    if (theme === 'paper') await page.screenshot({ path: test.info().outputPath(`gate-${theme}.png`) });
    const inputs = page.locator('[class*="gt-"] input');
    await inputs.nth(0).fill('Send the proposal to Acme');
    await inputs.nth(1).fill('Finish the networks lab report');
    await inputs.nth(2).fill('Two hours deep work on Slate');
    await page.getByRole('button', { name: /set signal/i }).click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: test.info().outputPath(`today-${theme}.png`) });
    for (const s of ['tasks', 'settings']) {
      await page.getByRole('link', { name: new RegExp(`^${s}$`, 'i') }).or(page.getByRole('button', { name: new RegExp(`^${s}$`, 'i') })).first().click();
      await page.waitForTimeout(700);
      await page.screenshot({ path: test.info().outputPath(`${s}-${theme}.png`), fullPage: s === 'settings' });
    }
  });
}
