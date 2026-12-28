import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { api_error } from '../../src/online/http';
import { create_sim_backend, type sim_backend } from '../../src/online/app/sim_backend';

/**
 * Dos rankings diferenciados (entre amigos / global del modo historia), modo historia solo desde la portada y
 * llamado a registrarse para guardar el progreso. Pestañas sobre el banco de pruebas de amigos; el flujo de acceso
 * contra el servidor simulado completo.
 */
const harness = '/src/online/friends/harness.html';
const clave = 'Zorro-Azul-42';
const online = '/?test_mode=true&inicio=on&online=on&online_api=fetch&poll=300';

const desborde = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('ranking con dos pestañas', () => {
  test('por defecto «Entre amigos»: subtítulo y contenido propios', async ({ page }) => {
    await page.goto(`${harness}?view=ranking`);
    await expect(page.getByRole('tablist')).toBeVisible();
    await expect(page.getByTestId('ranking-tab-amigos')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('ranking-tab-global')).toHaveAttribute('aria-selected', 'false');
    await expect(page.getByTestId('ranking-titulo')).toContainText('Ranking entre amigos');
    await expect(page.getByTestId('ranking-subtitulo')).toHaveText('Solo tú y tus amigos · partidas online');
    await expect(page.getByTestId('ranking-row').first()).toBeVisible();
    await expect(page.getByTestId('ranking-global-list')).toHaveCount(0);
  });

  test('«Global»: subtítulo, columnas y mi fila resaltada; es otra cosa que la de amigos', async ({ page }) => {
    await page.goto(`${harness}?view=ranking`);
    await page.getByTestId('ranking-tab-global').click();
    await expect(page.getByTestId('ranking-tab-global')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('ranking-titulo')).toContainText('Ranking global');
    await expect(page.getByTestId('ranking-subtitulo')).toHaveText('Todos los jugadores · puntos del modo historia');
    const lista = page.getByTestId('ranking-global-list');
    for (const col of ['Puesto', 'Jugador', 'Puntos', 'Estrellas', 'Países']) await expect(lista).toContainText(col);
    const filas = page.getByTestId('ranking-global-row');
    await expect(filas).toHaveCount(3);
    await expect(filas.nth(0)).toContainText('almirante');
    await expect(filas.nth(0)).toHaveAttribute('data-self', 'false');
    await expect(filas.nth(1)).toHaveAttribute('data-self', 'true');
    await expect(filas.nth(1)).toHaveAttribute('aria-current', 'true');
    await expect(page.getByTestId('ranking-global-mi-puesto')).toContainText('#2');
    await expect(page.getByTestId('ranking-row')).toHaveCount(0);
  });

  test('teclado: ←/→, Inicio y Fin cambian de pestaña con tabindex móvil', async ({ page }) => {
    await page.goto(`${harness}?view=ranking`);
    const amigos = page.getByTestId('ranking-tab-amigos');
    const global = page.getByTestId('ranking-tab-global');
    await amigos.focus();
    await expect(global).toHaveAttribute('tabindex', '-1');
    await page.keyboard.press('ArrowRight');
    await expect(global).toHaveAttribute('aria-selected', 'true');
    await expect(global).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(amigos).toHaveAttribute('aria-selected', 'true');
    await expect(amigos).toBeFocused();
    await page.keyboard.press('End');
    await expect(global).toBeFocused();
    await page.keyboard.press('Home');
    await expect(amigos).toBeFocused();
    await expect(page.getByTestId('ranking-panel-amigos')).toHaveAttribute('aria-labelledby', 'ranking-tab-amigos-btn');
  });

  test('abrir directamente en Global', async ({ page }) => {
    await page.goto(`${harness}?view=ranking&tab=global`);
    await expect(page.getByTestId('ranking-tab-global')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('ranking-global-row').first()).toBeVisible();
  });

  test('mi puesto fuera del top 20 se muestra aparte', async ({ page }) => {
    await page.goto(`${harness}?view=ranking&tab=global&global=fuera`);
    await expect(page.getByTestId('ranking-global-row')).toHaveCount(20);
    await expect(page.getByTestId('ranking-global-row-me')).toBeVisible();
    await expect(page.getByTestId('ranking-global-row-me')).toContainText('57');
    await expect(page.getByTestId('ranking-global-mi-puesto')).toContainText('#57');
    await expect(page.getByTestId('ranking-global-mi-puesto')).toContainText('120');
  });

  test('estado vacío, carga, error con reintento y sesión requerida', async ({ page }) => {
    await page.goto(`${harness}?view=ranking&tab=global&global=vacio`);
    await expect(page.getByTestId('ranking-global-empty')).toHaveText('Aún nadie ha conquistado un país: sé el primero.');

    await page.goto(`${harness}?view=ranking&tab=global&lento=1`);
    await expect(page.getByTestId('ranking-global-loading')).toBeVisible();
    await expect(page.getByTestId('ranking-global-row').first()).toBeVisible({ timeout: 6000 });

    await page.goto(`${harness}?view=ranking`);
    await page.evaluate(() => (window as any).__harness.ranking_api.fail_next('server_error'));
    await page.getByTestId('ranking-tab-global').click();
    await expect(page.getByTestId('ranking-global-error')).toBeVisible();
    await page.getByTestId('ranking-global-retry').click();
    await expect(page.getByTestId('ranking-global-row').first()).toBeVisible();

    await page.goto(`${harness}?view=ranking&tab=global&global=login`);
    await expect(page.getByTestId('ranking-global-login-required')).toContainText('registrado');
    await page.getByTestId('ranking-global-login').click();
    expect(await page.evaluate(() => (window as any).__login)).toBe(1);
  });

  test('390 px sin desborde en ambas pestañas', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto(`${harness}?view=ranking&tab=global&global=fuera`);
    await expect(page.getByTestId('ranking-global-row-me')).toBeVisible();
    expect(await desborde(page)).toBeLessThanOrEqual(0);
    await page.getByTestId('ranking-tab-amigos').click();
    await expect(page.getByTestId('ranking-row').first()).toBeVisible();
    expect(await desborde(page)).toBeLessThanOrEqual(0);
  });
});

test.describe('modo historia solo en la portada', () => {
  test('el menú de modos ya no tiene historia (y online sí) y la portada la destaca', async ({ page }) => {
    await page.goto('/?test_mode=true&online=on');
    await expect(page.getByTestId('mode-menu')).toBeVisible();
    await expect(page.getByTestId('mode-historia')).toHaveCount(0);
    await expect(page.getByTestId('mode-cpu')).toBeVisible();
    await expect(page.getByTestId('mode-versus')).toBeVisible();
    await expect(page.getByTestId('mode-online')).toBeVisible();

    await page.goto('/?test_mode=true&inicio=on');
    await expect(page.getByTestId('home-historia-card')).toBeVisible();
    await expect(page.getByTestId('home-historia-registro')).toContainText('Regístrate para guardar tu progreso');
    await page.getByTestId('home-start-historia').click();
    await expect(page.getByTestId('screen-historia')).toBeVisible();
  });

  test('portada a 390 px sin desborde', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/?test_mode=true&inicio=on');
    await expect(page.getByTestId('home-historia-card')).toBeVisible();
    expect(await desborde(page)).toBeLessThanOrEqual(0);
  });

  test('salir del modo historia devuelve a la portada', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on');
    await page.getByTestId('home-start-historia').click();
    await page.getByTestId('historia-salir').click();
    await expect(page.getByTestId('home-page')).toBeVisible();
  });
});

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

async function registrar(page: Page, usuario: string) {
  await expect(page.getByTestId('auth-screen')).toBeVisible();
  await page.getByTestId('auth-tab-registro').click();
  await page.getByTestId('auth-usuario').fill(usuario);
  await page.getByTestId('auth-clave').fill(clave);
  await page.getByTestId('auth-submit').click();
}

test.describe('registro para guardar el progreso', () => {
  test.use({ viewport: { width: 390, height: 844 }, locale: 'es-ES' });

  test('sin sesión: aviso destacado, ir a registrarse y volver a historia con la sesión activa', async ({ page, context }) => {
    await attach(context, create_sim_backend());
    await page.goto(online);
    await page.getByTestId('home-start-historia').click();
    await expect(page.getByTestId('historia-aviso-registro')).toContainText('Para guardar tu avance y tu progreso debes registrarte o iniciar sesión');
    expect(await desborde(page)).toBeLessThanOrEqual(0);
    await page.getByTestId('historia-login').click();
    await registrar(page, 'ana');
    await expect(page.getByTestId('screen-historia')).toBeVisible();
    await expect(page.getByTestId('screen-online')).toHaveCount(0);
    await expect(page.getByTestId('historia-aviso-registro')).toHaveCount(0);
    await expect(page.getByTestId('historia-login')).toHaveCount(0);
  });

  test('cancelar el acceso vuelve al modo historia', async ({ page, context }) => {
    await attach(context, create_sim_backend());
    await page.goto(online);
    await page.getByTestId('home-start-historia').click();
    await page.getByTestId('historia-login').click();
    await expect(page.getByTestId('auth-screen')).toBeVisible();
    await page.getByTestId('auth-cancel').click();
    await expect(page.getByTestId('screen-historia')).toBeVisible();
    await expect(page.getByTestId('historia-aviso-registro')).toBeVisible();
  });

  test('«Ver ranking global» sin sesión pide acceso y abre la pestaña Global; el menú online abre «Entre amigos»', async ({ page, context }) => {
    await attach(context, create_sim_backend());
    await page.goto(online);
    await page.getByTestId('home-start-historia').click();
    await page.getByTestId('historia-ver-ranking').click();
    await registrar(page, 'ana');
    await expect(page.getByTestId('ranking-screen')).toHaveAttribute('data-tab', 'global');
    await expect(page.getByTestId('ranking-global-row').first()).toBeVisible();
    expect(await desborde(page)).toBeLessThanOrEqual(0);
    await page.getByTestId('online-exit').click();
    await expect(page.getByTestId('screen-historia')).toBeVisible();

    await page.goto(online);
    await page.getByTestId('home-start-online').click();
    await expect(page.getByTestId('online-menu')).toBeVisible();
    await page.getByTestId('online-menu-ranking').click();
    await expect(page.getByTestId('ranking-screen')).toHaveAttribute('data-tab', 'amigos');
    await expect(page.getByTestId('ranking-tab-amigos')).toHaveAttribute('aria-selected', 'true');
  });

  test('diálogo final sin sesión: «NO se guardó» con botón de registro y enlace al ranking global', async ({ page, context }) => {
    await attach(context, create_sim_backend());
    await page.goto(`${online}&historia_rapida=1`);
    await page.getByTestId('home-start-historia').click();
    await page.getByTestId('historia-select-pais').selectOption('Afghanistan');
    await page.getByTestId('historia-zarpar').click();
    await expect(page.getByTestId('historia-fin')).toBeVisible({ timeout: 25_000 });
    await expect(page.getByTestId('historia-fin-guardado')).toHaveText('Resultado sin guardar.');
    await expect(page.getByTestId('historia-fin-registro')).toContainText('Tu resultado NO se guardó. Regístrate para conservar tu progreso');
    await expect(page.getByTestId('historia-fin-login')).toBeVisible();
    await expect(page.getByTestId('historia-fin-ranking')).toBeVisible();
    await page.getByTestId('historia-fin-login').click();
    await registrar(page, 'beto');
    await expect(page.getByTestId('screen-historia')).toBeVisible();
  });

  test('sin el interruptor online no hay botón de registro pero sí el aviso', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on');
    await page.getByTestId('home-start-historia').click();
    await expect(page.getByTestId('historia-aviso-registro')).toBeVisible();
    await expect(page.getByTestId('historia-login')).toHaveCount(0);
  });
});
