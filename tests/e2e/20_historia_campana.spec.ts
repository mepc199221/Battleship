import { expect, test, type Page } from '@playwright/test';
import { orden_campana } from '../../src/engine/historia/campana';

/** Tarea 8.4: interfaz de la campaña (candados, totales, desbloqueo y 403 country_locked). API simulada con page.route. */

const SESION = { access_token: 'tok_falso', refresh_token: 'ref_falso', usuario: 'qa_mock' };
const total = orden_campana().length;
const iniciales = ['Afghanistan', 'Albania', 'Angola'];
const json = (status: number, cuerpo: unknown) => ({ status, contentType: 'application/json', body: JSON.stringify(cuerpo) });

async function abrir_historia(page: Page, extra = '') {
  await page.goto(`/?test_mode=true&inicio=on${extra}`);
  await page.getByTestId('home-start-historia').click();
  await expect(page.getByTestId('screen-historia')).toBeVisible();
}
const opcion = (page: Page, pais: string) => page.getByTestId('historia-select-pais').locator(`option[value="${pais}"]`);

test.describe('campaña: candados y totales', () => {
  test('sin sesión: solo los 3 primeros están abiertos; el resto, con candado y sin poder zarpar', async ({ page }) => {
    await abrir_historia(page);
    expect(orden_campana().slice(0, 3)).toEqual(iniciales);
    for (const p of iniciales) {
      await expect(opcion(page, p)).toBeEnabled();
      await expect(opcion(page, p)).toHaveAttribute('data-estado', 'abierto');
    }
    await expect(opcion(page, 'Japan')).toBeDisabled();
    await expect(opcion(page, 'Japan')).toContainText('🔒');
    expect(await page.getByTestId('historia-select-pais').locator('option[data-estado="abierto"]').count()).toBe(3);

    // Desde el mapa también se ve el candado y no se puede zarpar.
    await expect(page.getByTestId('country-japan')).toHaveAttribute('data-locked', 'true');
    await expect(page.getByTestId('country-albania')).toHaveAttribute('data-locked', 'false');
    await expect(page.getByTestId('mapa-candado-country-japan')).toBeAttached();
    await expect(page.getByTestId('map-leyenda-bloqueado')).toBeVisible();
    await page.getByTestId('country-japan').dispatchEvent('click');
    await expect(page.getByTestId('historia-estado')).toHaveAttribute('data-estado', 'bloqueado');
    await expect(page.getByTestId('historia-estado')).toContainText('Bloqueado');
    await expect(page.getByTestId('historia-zarpar')).toBeDisabled();
    await page.getByTestId('country-albania').dispatchEvent('click');
    await expect(page.getByTestId('historia-estado')).toHaveAttribute('data-estado', 'abierto');
    await expect(page.getByTestId('historia-zarpar')).toBeEnabled();
    await page.getByTestId('world-map').screenshot({ path: 'test-results/campana_mapa.png' });
  });

  test('totales: puntos, estrellas y «Conquistados N de M»', async ({ page }) => {
    await abrir_historia(page);
    await expect(page.getByTestId('historia-puntos-totales')).toHaveText('0');
    await expect(page.getByTestId('historia-estrellas-totales')).toContainText('0');
    await expect(page.getByTestId('historia-conquistados-total')).toHaveText(`0 de ${total}`);
  });

  test('el gancho de pruebas abre todos los países', async ({ page }) => {
    await abrir_historia(page, '&historia_desbloquear=todos');
    await expect(opcion(page, 'Japan')).toBeEnabled();
    await expect(page.getByTestId('country-japan')).toHaveAttribute('data-locked', 'false');
  });
});

test.describe('campaña: conquistar abre países', () => {
  test('sin sesión: conquistar abre 2 países (aviso en el diálogo) y se ven en el selector, el mapa y los totales', async ({ page }) => {
    await abrir_historia(page, '&historia_rapida=1');
    await page.getByTestId('historia-select-pais').selectOption('Afghanistan');
    await page.getByTestId('historia-zarpar').click();
    await page.waitForFunction(() => (window.__historia__?.objetos().length ?? 0) > 0, undefined, { timeout: 15_000 });
    await page.evaluate(() => window.__historia__!.autojugar(true));
    await expect(page.getByTestId('historia-fin')).toBeVisible({ timeout: 25_000 });
    await expect(page.getByTestId('historia-fin')).toHaveAttribute('data-resultado', 'victoria');
    await expect(page.getByTestId('historia-fin-desbloqueo')).toContainText('¡Nuevo país desbloqueado!');
    const nuevos = orden_campana().slice(3, 5);
    expect(((await page.getByTestId('historia-fin-desbloqueados').innerText()).split(',')).length).toBe(2);
    await expect(page.getByTestId('historia-fin-total')).toBeVisible();
    await page.getByTestId('historia-volver').click();
    await expect(page.getByTestId('screen-historia')).toBeVisible();
    for (const n of nuevos) {
      await expect(opcion(page, n)).toBeEnabled();
      await expect(page.getByTestId(`country-${n.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`)).toHaveAttribute('data-locked', 'false');
    }
    await expect(page.getByTestId('historia-conquistados-total')).toHaveText(`1 de ${total}`);
    expect(Number(await page.getByTestId('historia-puntos-totales').innerText())).toBeGreaterThan(0);
    await expect(opcion(page, 'Afghanistan')).toHaveAttribute('data-estado', 'conquistado');
    await expect(opcion(page, orden_campana()[5])).toBeDisabled();
  });

  test('con sesión: muestra los datos del servidor y el diálogo nombra los países de desbloqueados_nuevos', async ({ page }) => {
    await page.addInitScript((s) => localStorage.setItem('ba_online_session', JSON.stringify(s)), SESION);
    await page.route('**/api/historia/**', (r) => {
      const accion = new URL(r.request().url()).pathname.split('/').pop();
      if (accion === 'progreso')
        return r.fulfill(
          json(200, {
            paises: [{ country: 'Albania', conquered_at: '2026-01-01T00:00:00Z', best_score: 1200, best_time_ms: 60000, stars: 2 }],
            desbloqueados: [...iniciales, 'Japan', 'Canada'],
            siguientes: [],
            puntos_totales: 1234,
            estrellas_totales: 5,
            conquistados_total: 1,
          }),
        );
      if (accion === 'inicio') return r.fulfill(json(200, { run_id: 'r1', seed: 77, level: 1, started_at: new Date().toISOString() }));
      return r.fulfill(
        json(200, {
          status: 'completada',
          score: 900,
          stars: 3,
          conquistado: true,
          progreso: { country: 'Afghanistan', conquered_at: '2026-02-01T00:00:00Z', best_score: 900, best_time_ms: 60000, stars: 3 },
          puntos_totales: 2134,
          desbloqueados_nuevos: ['Brazil', 'Egypt'],
        }),
      );
    });
    await abrir_historia(page, '&historia_rapida=1');
    await expect(page.getByTestId('historia-puntos-totales')).toHaveText('1234');
    await expect(page.getByTestId('historia-estrellas-totales')).toContainText('5');
    await expect(opcion(page, 'Japan')).toBeEnabled(); // el servidor manda sobre el cálculo local
    await page.getByTestId('historia-select-pais').selectOption('Afghanistan');
    await page.getByTestId('historia-zarpar').click();
    await expect(page.getByTestId('historia-fin')).toBeVisible({ timeout: 25_000 });
    await expect(page.getByTestId('historia-fin-desbloqueo')).toContainText('¡Nuevo país desbloqueado!');
    await expect(page.getByTestId('historia-fin-desbloqueados')).toHaveText('Brasil, Egipto');
    await expect(page.getByTestId('historia-fin-total')).toContainText('2134');
  });

  test('un 403 country_locked del servidor devuelve al mapa con un mensaje claro', async ({ page }) => {
    await page.addInitScript((s) => localStorage.setItem('ba_online_session', JSON.stringify(s)), SESION);
    await page.route('**/api/historia/**', (r) => {
      const accion = new URL(r.request().url()).pathname.split('/').pop();
      if (accion === 'progreso') return r.fulfill(json(200, { paises: [] }));
      return r.fulfill(json(403, { error: { code: 'country_locked', message: 'Ese país aún está bloqueado.' } }));
    });
    await abrir_historia(page);
    await page.getByTestId('historia-select-pais').selectOption('Afghanistan');
    await page.getByTestId('historia-zarpar').click();
    await expect(page.getByTestId('historia-aviso-mapa')).toContainText('bloqueado');
    await expect(page.getByTestId('screen-historia')).toBeVisible();
    await expect(page.getByTestId('historia-escena')).toHaveCount(0);
  });
});
