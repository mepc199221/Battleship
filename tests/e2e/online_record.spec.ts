import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { api_error } from '../../src/online/http';
import { create_sim_backend, type sim_backend } from '../../src/online/app/sim_backend';

/** «Mi récord» en 390 px contra el servidor simulado; los datos con estrellas se inyectan con page.route. */
const clave = 'Zorro-Azul-42';

async function attach(context: BrowserContext, sim: sim_backend) {
  await context.route('**/api/**', async (route) => {
    const request = route.request();
    const token = (await request.headerValue('authorization'))?.replace('Bearer ', '') ?? null;
    const url = new URL(request.url());
    let body: unknown;
    try {
      body = request.postDataJSON();
    } catch {
      body = undefined;
    }
    try {
      const data = await sim.handle(token, request.method() as 'GET' | 'POST' | 'DELETE', url.pathname + url.search, body);
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data ?? {}) });
    } catch (e) {
      if (e instanceof api_error) return route.fulfill({ status: e.status, contentType: 'application/json', body: JSON.stringify({ error: { code: e.code, message: e.message } }) });
      return route.abort('internetdisconnected');
    }
  });
}

async function enter(page: Page) {
  await page.goto('/?test_mode=true&online=on&online_api=fetch&poll=300');
  await page.getByTestId('mode-online').click();
  await page.getByTestId('auth-tab-registro').click();
  await page.getByTestId('auth-usuario').fill('ana');
  await page.getByTestId('auth-clave').fill(clave);
  await page.getByTestId('auth-submit').click();
  await expect(page.getByTestId('online-menu')).toBeVisible();
}

test.describe('Mi récord', () => {
  test.use({ viewport: { width: 390, height: 844 }, locale: 'es-ES' });

  test('sin partidas: estado vacío con instrucciones y sin desbordar', async ({ page, context }) => {
    await attach(context, create_sim_backend());
    await enter(page);
    await page.getByTestId('online-menu-record').click();
    await expect(page.getByTestId('record-total')).toHaveText('0');
    await expect(page.getByTestId('record-losses')).toHaveText('0');
    await expect(page.getByTestId('record-winpct')).toHaveText('0,0 %');
    await expect(page.getByTestId('record-empty')).toContainText('Jugar');
    await expect(page.getByTestId('record-note')).toContainText('menos de 5 disparos');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.getByTestId('record-back').click();
    await expect(page.getByTestId('online-menu')).toBeVisible();
  });

  test('con datos: estrellas, rango, porcentajes e historial', async ({ page, context }) => {
    await attach(context, create_sim_backend());
    await enter(page);
    await page.route('**/api/ranking', (r) =>
      r.fulfill({ json: { rows: [{ user_id: 'u1', nickname: 'ana', general_seed: 'ana', wins: 7, losses: 3, accuracy: 41.5, is_self: true }] } }),
    );
    await page.route('**/api/matches', (r) =>
      r.fulfill({
        json: {
          matches: [
            { id: 'r1', opponent_id: 'b', opponent_nickname: 'beto', result: 'win', shots: 30, hits: 17, accuracy: 56.7, finished_at: '2026-12-01T10:00:00Z' },
            { id: 'r2', opponent_id: 'c', opponent_nickname: 'carla', result: 'loss', shots: 40, hits: 10, accuracy: 25, finished_at: '2026-11-30T10:00:00Z' },
          ],
          next_cursor: null,
        },
      }),
    );
    await page.getByTestId('online-menu-record').click();
    await expect(page.getByTestId('record-stars')).toHaveAttribute('aria-label', '7 estrellas, rango Marinero, faltan 3 para el siguiente');
    await expect(page.getByTestId('record-stars-count')).toContainText('7');
    await expect(page.getByTestId('record-losses')).toHaveText('3');
    await expect(page.getByTestId('record-total')).toHaveText('10');
    await expect(page.getByTestId('record-winpct')).toHaveText('70,0 %');
    await expect(page.getByTestId('record-accuracy')).toHaveText('41,5 %');
    await expect(page.getByTestId('record-match')).toHaveCount(2);
    await expect(page.getByTestId('record-match').first()).toHaveAttribute('data-result', 'win');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test('error: explica qué hacer y reintenta', async ({ page, context }) => {
    await attach(context, create_sim_backend());
    await enter(page);
    let fail = true;
    await page.route('**/api/ranking', (r) => (fail ? r.abort('internetdisconnected') : r.fallback()));
    await page.getByTestId('online-menu-record').click();
    await expect(page.getByTestId('record-error')).toContainText('Sin conexión');
    fail = false;
    await page.getByTestId('record-retry').click();
    await expect(page.getByTestId('record-summary')).toBeVisible();
  });
});
