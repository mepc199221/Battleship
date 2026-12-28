import { expect, test, type Page } from '@playwright/test';
import { api_error } from '../../src/online/http';
import { create_sim_backend, type sim_backend } from '../../src/online/app/sim_backend';

/** «Artefactos» dentro del modo online integrado (servidor simulado completo en el proceso de pruebas, vía `fetch`). */
const clave = 'Zorro-Azul-42';

async function abrir(page: Page, sim: sim_backend) {
  await page.route('**/api/**', async (route) => {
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
  await page.goto('/?test_mode=true&online=on&online_api=fetch&poll=300');
}

async function registrar(page: Page, usuario: string) {
  await page.getByTestId('mode-online').click();
  await page.getByTestId('auth-tab-registro').click();
  await page.getByTestId('auth-usuario').fill(usuario);
  await page.getByTestId('auth-clave').fill(clave);
  await page.getByTestId('auth-submit').click();
  await expect(page.getByTestId('online-menu')).toBeVisible();
}

test.use({ viewport: { width: 390, height: 844 } });

test.describe('Artefactos en el modo online', () => {
  test('el acceso aparece solo con sesión, muestra el saldo y la compra lo actualiza en el menú', async ({ page }) => {
    const sim = create_sim_backend();
    await abrir(page, sim);
    await expect(page.getByTestId('online-menu-artifacts')).toHaveCount(0); // sin sesión no hay tienda
    await expect(page.getByTestId('mode-online')).toBeVisible(); // y el juego local sigue disponible
    await registrar(page, 'capitana');
    sim.artefactos_de('capitana')!.acreditar(0);
    const boton = page.getByTestId('online-menu-artifacts');
    await expect(boton).toBeVisible();
    await expect(page.getByTestId('online-menu-balance')).toContainText('300 ⚓');
    await boton.click();
    await expect(page.getByTestId('online-view')).toHaveAttribute('data-view', 'artifacts');
    await expect(page.getByTestId('artefactos-saldo')).toHaveText('300 ⚓ Anclas');
    await page.locator('[data-testid="item-card"][data-item="pint_coral"]').getByTestId('item-buy').click();
    await page.getByTestId('compra-confirmar').click();
    await expect(page.getByTestId('artefactos-saldo')).toHaveText('150 ⚓ Anclas');
    await page.getByTestId('artefactos-volver').click();
    await expect(page.getByTestId('online-menu-balance')).toContainText('150 ⚓');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });

  test('la bonificación diaria y las Anclas ganadas jugando se reflejan en la pestaña', async ({ page }) => {
    const sim = create_sim_backend();
    await abrir(page, sim);
    await registrar(page, 'marinera');
    sim.artefactos_de('marinera')!.acreditar(100);
    await page.getByTestId('online-menu-artifacts').click();
    await expect(page.getByTestId('artefactos-saldo')).toHaveText('400 ⚓ Anclas');
    await page.getByTestId('bono-reclamar').click();
    await expect(page.getByTestId('artefactos-saldo')).toHaveText('425 ⚓ Anclas');
    await expect(page.getByTestId('bono-ya')).toBeVisible();
  });
});
