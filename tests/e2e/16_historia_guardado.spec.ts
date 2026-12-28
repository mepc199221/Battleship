import { expect, test, type Page } from '@playwright/test';

/** Tarea 6.4: mensajes claros cuando el guardado del modo historia falla (401, 422, 5xx) y reintento del guardado. */

const sesion = { access_token: 'token-de-prueba', refresh_token: 'refresco-de-prueba', usuario: 'Capitana' };
const json = (status: number, body: unknown) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
const error = (code: string, message: string) => ({ error: { code, message } });

interface servidor {
  inicio: () => ReturnType<typeof json>;
  fin: () => ReturnType<typeof json>;
  llamadas_fin: number;
}

/** Sesión guardada en el navegador y API de historia simulada con `page.route` (no hay backend en las pruebas). */
async function preparar(page: Page, s: Partial<Pick<servidor, 'inicio' | 'fin'>>): Promise<servidor> {
  const srv: servidor = {
    inicio: () => json(200, { run_id: 'run-1', seed: 123456, level: 1, started_at: new Date().toISOString() }),
    fin: () => json(200, { status: 'derrota', score: 400, stars: 1, conquistado: false }),
    llamadas_fin: 0,
    ...s,
  };
  await page.addInitScript((ses) => localStorage.setItem('ba_online_session', JSON.stringify(ses)), sesion);
  await page.route('**/api/historia/**', (r) => {
    const url = r.request().url();
    if (url.includes('/progreso')) return r.fulfill(json(200, { paises: [] }));
    if (url.includes('/inicio')) return r.fulfill(srv.inicio());
    srv.llamadas_fin++;
    return r.fulfill(srv.fin());
  });
  return srv;
}

async function zarpar(page: Page) {
  await page.goto('/?test_mode=true&inicio=on&historia_rapida=1');
  await page.getByTestId('home-start-historia').click();
  await page.getByTestId('historia-select-pais').selectOption('Afghanistan');
  await expect(page.getByTestId('historia-pais')).toContainText('Nivel');
  await page.getByTestId('historia-zarpar').click();
}

test.describe('modo historia: errores de guardado', () => {
  test('iniciar con 401 avisa de que hay que iniciar sesión de nuevo y deja jugar', async ({ page }) => {
    await preparar(page, { inicio: () => json(401, error('unauthorized', 'Token caducado')) });
    await zarpar(page);
    await expect(page.getByTestId('historia-aviso')).toHaveText('Inicia sesión de nuevo para guardar tu progreso');
    await expect(page.getByTestId('historia-aviso')).not.toContainText('No se pudo conectar');
    await expect(page.getByTestId('historia-escena')).toBeVisible();
    await expect(page.getByTestId('historia-fin')).toBeVisible({ timeout: 25_000 });
    await expect(page.getByTestId('historia-fin-guardado')).toHaveText('Resultado sin guardar.');
  });

  test('finalizar con 401: mensaje de sesión caducada y reintento que guarda', async ({ page }) => {
    const srv = await preparar(page, { fin: () => json(401, error('unauthorized', 'Token caducado')) });
    await zarpar(page);
    const guardado = page.getByTestId('historia-fin-guardado');
    await expect(guardado).toContainText('no se guardó', { timeout: 25_000 });
    await expect(guardado).toContainText('sesión caducó');
    await expect(guardado).toHaveAttribute('role', 'alert');
    srv.fin = () => json(200, { status: 'derrota', score: 777, stars: 2, conquistado: false });
    await page.getByTestId('historia-reintentar-guardado').click();
    await expect(guardado).toHaveText('Progreso guardado en su cuenta.');
    await expect(page.getByTestId('historia-fin-puntos')).toHaveText('777');
    await expect(page.getByTestId('historia-reintentar-guardado')).toHaveCount(0);
    expect(srv.llamadas_fin).toBe(2);
  });

  test('finalizar con 422: dice que el servidor no pudo validar y no ofrece reintentar', async ({ page }) => {
    const srv = await preparar(page, { fin: () => json(422, error('invalid_run', 'Partida no válida')) });
    await zarpar(page);
    const guardado = page.getByTestId('historia-fin-guardado');
    await expect(guardado).toContainText('el servidor no pudo validar la partida', { timeout: 25_000 });
    await expect(guardado).not.toContainText('culpa');
    await expect(page.getByTestId('historia-reintentar-guardado')).toHaveCount(0);
    await expect(page.getByTestId('historia-reintentar')).toBeVisible();
    expect(srv.llamadas_fin).toBe(1);
  });

  test('finalizar con 500: mensaje de servidor y reintento (que puede volver a fallar)', async ({ page }) => {
    const srv = await preparar(page, { fin: () => json(500, error('internal', 'Fallo')) });
    await zarpar(page);
    const guardado = page.getByTestId('historia-fin-guardado');
    await expect(guardado).toContainText('el servidor tuvo un problema', { timeout: 25_000 });
    await page.getByTestId('historia-reintentar-guardado').click();
    await expect(guardado).toContainText('el servidor tuvo un problema');
    await expect(page.getByTestId('historia-reintentar-guardado')).toBeVisible();
    expect(srv.llamadas_fin).toBe(2);
  });
});
