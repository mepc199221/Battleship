import { expect, test } from '@playwright/test';

test('Playwright no envía ninguna petición a Sentry y el juego carga sin avisos de error', async ({ page }) => {
  const peticiones: string[] = [];
  const errores: string[] = [];
  page.on('request', (r) => peticiones.push(r.url()));
  page.on('pageerror', (e) => errores.push(e.message));

  await page.goto('/?test_mode=true');
  await page.waitForLoadState('networkidle');

  expect(peticiones.filter((u) => /sentry\.io|ingest\.|\/envelope/i.test(u))).toEqual([]);
  expect(errores).toEqual([]);
  expect(await page.evaluate(() => navigator.webdriver)).toBe(true);
});
