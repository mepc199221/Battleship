import { expect, test, type Page } from '@playwright/test';

/** Sesión caducada: renovación transparente con el refresh token y, si no hay remedio, aviso claro y portada sin sesión. */

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (exp_s: number) => `${b64({ alg: 'HS256' })}.${b64({ exp: exp_s })}.firma`;
const ahora = () => Math.floor(Date.now() / 1000);
const json = (status: number, body: unknown) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
const nuevo = { access_token: jwt(ahora() + 3600), refresh_token: 'refresh-nuevo-0001' };

async function preparar(page: Page, access: string, refresh_ok: boolean) {
  await page.addInitScript(
    (ses) => localStorage.setItem('ba_online_session', JSON.stringify(ses)),
    { access_token: access, refresh_token: 'refresh-viejo-0001', usuario: 'Capitana' },
  );
  const visto = { refresh: 0, tokens_en_datos: [] as string[] };
  await page.route('**/api/auth/refresh', (r) => {
    visto.refresh++;
    return r.fulfill(refresh_ok ? json(200, nuevo) : json(401, { error: { code: 'sesion_invalida', message: 'x' } }));
  });
  await page.route('**/api/historia/**', (r) => {
    const auth = r.request().headers().authorization ?? '';
    visto.tokens_en_datos.push(auth);
    if (auth !== `Bearer ${nuevo.access_token}`) return r.fulfill(json(401, { error: { code: 'unauthenticated', message: 'x' } }));
    return r.fulfill(json(200, { paises: [], puntos_totales: 150, estrellas_totales: 2 }));
  });
  return visto;
}

test.describe('sesión caducada', () => {
  test('token caducado: se renueva solo y el modo historia muestra el progreso real (portada con sesión)', async ({ page }) => {
    const visto = await preparar(page, jwt(ahora() - 600), true);
    await page.goto('/?test_mode=true&inicio=on&online=on');
    await expect(page.getByTestId('home-start-historia')).toBeVisible();
    await expect(page.getByTestId('home-login')).toHaveCount(0);
    await page.getByTestId('home-start-historia').click();
    await expect(page.getByTestId('historia-puntos-totales')).toHaveText('150');
    await expect(page.getByTestId('aviso-sesion-caducada')).toHaveCount(0);
    expect(visto.refresh).toBe(1);
    expect(visto.tokens_en_datos.every((t) => t === `Bearer ${nuevo.access_token}`)).toBe(true);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ba_online_session')!).refresh_token)).toBe('refresh-nuevo-0001');
  });

  test('sin remedio al cargar: la portada vuelve a «sin sesión» y el progreso avisa en lugar de mostrar ceros', async ({ page }) => {
    await preparar(page, jwt(ahora() - 600), false);
    await page.goto('/?test_mode=true&inicio=on&online=on');
    await expect(page.getByTestId('home-login')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('ba_online_session'))).toBeNull();
    await page.getByTestId('home-start-historia').click();
    await expect(page.getByTestId('screen-historia')).toBeVisible();
    await expect(page.getByTestId('historia-aviso-registro')).toBeVisible(); // modo sin sesión normal; no se muestran datos falsos de cuenta
  });

  test('el token parece vigente pero el servidor lo rechaza y el refresh también: aviso «Tu sesión caducó» con botón de iniciar sesión, sin ceros', async ({ page }) => {
    await preparar(page, jwt(ahora() + 3600), false);
    await page.goto('/?test_mode=true&inicio=on&online=on');
    await page.getByTestId('home-start-historia').click();
    const aviso = page.getByTestId('aviso-sesion-caducada');
    await expect(aviso).toBeVisible();
    await expect(aviso).toHaveAttribute('role', 'alert');
    await expect(aviso).toContainText('Tu sesión caducó. Inicia sesión para continuar');
    await expect(page.getByTestId('historia-puntos-totales')).toHaveCount(0);
    await expect(page.getByTestId('historia-totales')).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('ba_online_session'))).toBeNull();
    await page.getByTestId('aviso-sesion-caducada-login').click();
    await expect(page.getByTestId('form-entrar')).toBeVisible();
  });
});
