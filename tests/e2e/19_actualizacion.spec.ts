import { expect, test } from '@playwright/test';

test('el aviso de versión nueva aparece, no recarga solo y «Actualizar ahora» recarga', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.setItem('battleship.tour_visto', '1'); } catch {} });
  await page.goto('/');
  await expect(page.getByTestId('update-banner')).toHaveCount(0);
  await page.evaluate(() => { (window as unknown as { __marca: number }).__marca = 1; window.dispatchEvent(new CustomEvent('ba:nueva-version')); });
  const aviso = page.getByTestId('update-banner');
  await expect(aviso).toBeVisible();
  await expect(aviso).toContainText('versión nueva');
  expect(await page.evaluate(() => (window as unknown as { __marca?: number }).__marca)).toBe(1); // no recargó sola
  await Promise.all([page.waitForNavigation(), page.getByTestId('update-reload').click()]);
  expect(await page.evaluate(() => (window as unknown as { __marca?: number }).__marca)).toBeUndefined(); // recargó
  await expect(page.getByTestId('update-banner')).toHaveCount(0);
});
