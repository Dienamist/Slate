import { test } from '@playwright/test';
import { onboard, routeGitHub, seededRepo } from './helpers';

/** Review screenshots (not assertions). Run with SCREENS=1. */
test.skip(!process.env.SCREENS, 'set SCREENS=1 to capture review screenshots');

for (const vp of [{ name: 'landscape', width: 1180, height: 820 }, { name: 'portrait', width: 820, height: 1180 }]) {
  test(`screens ${vp.name}`, async ({ page }) => {
    await page.setViewportSize(vp);
    await page.clock.install({ time: new Date('2026-12-12T05:00:00Z') });
    const gh = seededRepo();
    gh.commitFiles({
      'tasks/tasks.md': gh.files()['tasks/tasks.md']!.replace(/\n$/, '\n| t001 | Call the printer | Business | 2026-12-12T17:00 | P1 | Todo |  |\n| t002 | Renew domain | Business | 2026-12-10 | P2 | Todo |  |\n'),
      'school/deadlines.md': gh.files()['school/deadlines.md']!.replace(/\n$/, '\n| d001 | Networks lab report |  | Lab | 2026-12-12T23:59 | 10 | Todo |  |  |\n'),
      'business/clients.md': gh.files()['business/clients.md']!.replace(/\n$/, '\n| c001 | Ahmed | Acme Ltd | Proposal | 150000 | Send revised PDF | 2026-12-14 |  |  |\n'),
    });
    await routeGitHub(page, gh);
    await onboard(page);
    await page.locator('.gt-subtitle').waitFor({ timeout: 15_000 });
    await page.screenshot({ path: test.info().outputPath(`gate-${vp.name}.png`) });
    const inputs = page.locator('[class*="gt-"] input');
    await inputs.nth(0).fill('Send the proposal to Acme');
    await inputs.nth(1).fill('Finish the networks lab report');
    await inputs.nth(2).fill('Two hours deep work on Slate');
    await page.getByRole('button', { name: /set signal/i }).click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: test.info().outputPath(`today-${vp.name}.png`), fullPage: true });
    for (const section of ['business', 'school', 'tasks']) {
      await page.getByRole('link', { name: new RegExp(`^${section}$`, 'i') }).or(page.getByRole('button', { name: new RegExp(`^${section}$`, 'i') })).first().click();
      await page.waitForTimeout(800);
      await page.screenshot({ path: test.info().outputPath(`${section}-${vp.name}.png`) });
    }
  });
}
