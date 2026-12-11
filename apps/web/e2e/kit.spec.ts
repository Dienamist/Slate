import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

type Mode = 'paper' | 'night' | 'mono';

const MODES: Mode[] = ['paper', 'night', 'mono'];

async function setMode(page: Page, mode: Mode): Promise<void> {
  const night = page.getByRole('switch', { name: 'Night' });
  const mono = page.getByRole('switch', { name: 'Pure mono' });
  const wantNight = mode === 'night';
  const wantMono = mode === 'mono';

  if ((await night.getAttribute('aria-checked')) !== String(wantNight)) {
    await night.click();
  }
  if ((await mono.getAttribute('aria-checked')) !== String(wantMono)) {
    await mono.click();
  }

  await expect(night).toHaveAttribute('aria-checked', String(wantNight));
  await expect(mono).toHaveAttribute('aria-checked', String(wantMono));
}

for (const mode of MODES) {
  test(`visual snapshot: ${mode}`, async ({ page, browserName }) => {
    test.skip(
      browserName === 'webkit' && !process.env.WEBKIT_SNAPSHOTS,
      'webkit snapshots are generated in CI',
    );

    await page.goto('kit');
    await setMode(page, mode);
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => {
      const active = document.activeElement;
      if (active instanceof HTMLElement) active.blur();
    });

    // Full-page capture cannot represent a viewport-fixed bar; put the status line
    // in normal flow at the end of the document so the snapshot has no overlap.
    await page.addStyleTag({ content: '.pk-status { position: static; }' });

    await expect(page).toHaveScreenshot(`kit-${mode}.png`, { fullPage: true });
  });
}

test('clicking a signal check toggles aria-pressed', async ({ page }) => {
  await page.goto('kit');
  const check = page.getByTestId('kit-signal').getByRole('button').first();

  await expect(check).toHaveAttribute('aria-pressed', 'false');
  await check.click();
  await expect(check).toHaveAttribute('aria-pressed', 'true');
  await check.click();
  await expect(check).toHaveAttribute('aria-pressed', 'false');
});

test('sheet opens and closes with Escape', async ({ page }) => {
  await page.goto('kit');
  await page.getByRole('button', { name: 'SHEET · RIGHT' }).click();

  const sheet = page.getByRole('dialog', { name: 'SHEET RIGHT' });
  await expect(sheet).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
});

test('/kit deep link loads directly', async ({ page }) => {
  await page.goto('/Slate/kit');
  await expect(page.getByRole('heading', { name: 'PAPER KIT' })).toBeVisible();
});
