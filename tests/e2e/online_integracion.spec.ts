import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { api_error } from '../../src/online/http';
import { create_sim_backend, type sim_backend } from '../../src/online/app/sim_backend';
import type { room_state } from '../../src/online/rooms/types';

/**
 * Integración del modo online en App.tsx: dos navegadores contra UN servidor simulado completo
 * (auth, amistades, retos, salas, chat, ranking) que vive en el proceso de pruebas y atiende `/api/*`.
 * La aplicación se abre con `?test_mode=true&online=on&online_api=fetch` (usa `fetch` real hacia `/api/*`).
 */
const clave = 'Zorro-Azul-42';
const all_cells = 'ABCDEFGHIJ'.split('').flatMap((col) => Array.from({ length: 10 }, (_, i) => `${col}${i + 1}`));

async function attach(context: BrowserContext, sim: sim_backend): Promise<void> {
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
      if (e instanceof api_error) {
        const error = { code: e.code, message: e.message, ...(e.retry_after_s ? { retry_after_s: e.retry_after_s } : {}) };
        return route.fulfill({ status: e.status, contentType: 'application/json', body: JSON.stringify({ error }) });
      }
      return route.abort('internetdisconnected');
    }
  });
}

async function open(browser: Browser, sim: sim_backend, path = '/'): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ locale: 'es-ES', reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
  await attach(context, sim);
  const page = await context.newPage();
  await page.goto(`${path}?test_mode=true&online=on&online_api=fetch&poll=300`);
  return { context, page };
}

async function register(page: Page, usuario: string) {
  await page.getByTestId('mode-online').click();
  await expect(page.getByTestId('auth-screen')).toBeVisible();
  await page.getByTestId('auth-tab-registro').click();
  await page.getByTestId('auth-usuario').fill(usuario);
  await page.getByTestId('auth-clave').fill(clave);
  await page.getByTestId('auth-submit').click();
  await expect(page.getByTestId('online-menu')).toBeVisible();
  await expect(page.getByTestId('online-welcome')).toContainText(usuario);
}

const token_of = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem('ba_online_session') ?? '{}') as { access_token: string }).access_token);

test.describe('Modo online integrado en la aplicación', () => {
  test.setTimeout(90_000);

  test('sin el interruptor no aparece nada online', async ({ page }) => {
    await page.goto('/?test_mode=true');
    await expect(page.getByTestId('mode-menu')).toBeVisible();
    await expect(page.getByTestId('mode-online')).toHaveCount(0);
    await expect(page.getByTestId('screen-online')).toHaveCount(0);
    await expect(page.getByTestId('account-btn')).toHaveCount(0);
    // Un enlace /sala/<código> tampoco abre nada online.
    await page.goto('/sala/ABC234?test_mode=true');
    await expect(page.getByTestId('screen-online')).toHaveCount(0);
    await expect(page.getByTestId('screen-map')).toBeVisible();
    // Con el parámetro pero sin modo de prueba (producción) tampoco: la URL no activa el interruptor.
    await page.goto('/?online=on');
    await expect(page.getByTestId('mode-online')).toHaveCount(0);
  });

  test('flujo completo: registro, amigos, reto, partida entre dos navegadores, revancha, chat y ranking', async ({ browser }) => {
    const sim = create_sim_backend({ rooms: { first_turn: 'host' } });
    const ana = await open(browser, sim);
    const beto = await open(browser, sim);
    await register(ana.page, 'ana');
    await register(beto.page, 'beto');

    // Ana agrega a Beto por apodo.
    await ana.page.getByTestId('online-menu-friends').click();
    await ana.page.getByTestId('add-friend-input').fill('beto');
    await ana.page.getByTestId('add-friend-submit').click();
    await expect(ana.page.getByTestId('request-out')).toHaveCount(1);

    // Beto ve el aviso en el menú y acepta.
    await beto.page.getByTestId('online-exit').isVisible();
    await beto.page.getByTestId('online-menu-friends').click();
    await expect(beto.page.getByTestId('request-in')).toHaveCount(1);
    await beto.page.getByTestId('request-accept').click();
    await expect(beto.page.getByTestId('friend-row')).toHaveCount(1);

    // Ana recarga su lista, ve a Beto en línea (presencia simulada) y lo reta.
    await ana.page.getByTestId('friends-back').click();
    await ana.page.getByTestId('online-menu-friends').click();
    await expect(ana.page.getByTestId('friend-row')).toHaveCount(1);
    await expect(ana.page.getByTestId('friend-challenge')).toBeEnabled({ timeout: 15_000 });
    await ana.page.getByTestId('friend-challenge').click();
    await expect(ana.page.getByTestId('online-room')).toHaveAttribute('data-status', 'waiting');
    const code = (await ana.page.getByTestId('room-header').getByTestId('room-code').textContent())!.trim();
    expect(ana.page.url()).toContain(`/sala/${code}`);

    // Beto recibe el reto y acepta.
    await expect(beto.page.getByTestId('challenge-banner')).toContainText('ana');
    await beto.page.getByTestId('challenge-accept').click();
    await expect(beto.page.getByTestId('online-room')).toHaveAttribute('data-status', 'placing');
    await expect(ana.page.getByTestId('online-room')).toHaveAttribute('data-status', 'placing');

    // Chat de sala (en móvil el panel empieza plegado).
    for (const p of [ana, beto]) await p.page.getByTestId('chat-collapse').click();
    await ana.page.getByTestId('chat-input').fill('Buena suerte, beto');
    await ana.page.getByTestId('chat-send').click();
    await expect(beto.page.getByTestId('chat-message-body').first()).toContainText('Buena suerte, beto');

    // Despliegue y batalla.
    for (const p of [ana, beto]) {
      await p.page.getByTestId('auto-deploy-button').click();
      await p.page.getByTestId('start-battle-button').click();
    }
    await expect(ana.page.getByTestId('room-battle')).toBeVisible();
    await expect(beto.page.getByTestId('room-battle')).toBeVisible();
    await expect(ana.page.getByTestId('online-turn-indicator')).toHaveAttribute('data-turn', 'mine');

    const ana_token = await token_of(ana.page);
    const beto_token = await token_of(beto.page);
    const view = async (t: string) => (await sim.handle(t, 'GET', `/api/rooms/state?code=${code}`)) as room_state;
    const ana_cells = (await view(ana_token)).my_ships!.flatMap((s) => s.cells);
    const beto_cells = (await view(beto_token)).my_ships!.flatMap((s) => s.cells);
    const spare = all_cells.filter((c) => !ana_cells.includes(c));

    // Primer disparo de Ana desde la interfaz; el resto, directo contra el servidor.
    await ana.page.getByTestId(`enemy-cell-${beto_cells[0]}`).click();
    await expect(ana.page.getByTestId(`enemy-cell-${beto_cells[0]}`)).toHaveAttribute('data-state', 'hit');
    await expect(beto.page.getByTestId('online-turn-indicator')).toHaveAttribute('data-turn', 'mine');
    let i = 0;
    for (const cell of beto_cells.slice(1)) {
      await sim.handle(beto_token, 'POST', '/api/rooms/shoot', { code, cell: spare[i++] });
      const r = (await sim.handle(ana_token, 'POST', '/api/rooms/shoot', { code, cell })) as { game_over?: boolean };
      if (r.game_over) break;
    }
    await expect(ana.page.getByTestId('room-endgame')).toHaveAttribute('data-outcome', 'victory');
    await expect(beto.page.getByTestId('room-endgame')).toHaveAttribute('data-outcome', 'defeat');

    // Revancha: ambos la piden y pasan a una sala nueva en despliegue.
    await ana.page.getByTestId('room-rematch').click();
    await beto.page.getByTestId('room-rematch').click();
    await expect(ana.page.getByTestId('online-room')).toHaveAttribute('data-status', 'placing');
    await expect(beto.page.getByTestId('online-room')).toHaveAttribute('data-status', 'placing');
    expect((await ana.page.getByTestId('room-header').getByTestId('room-code').textContent())!.trim()).not.toBe(code);

    // Ana abandona la revancha y consulta ranking e historial.
    await ana.page.getByTestId('auto-deploy-button').click();
    await ana.page.getByTestId('start-battle-button').click();
    await ana.page.getByTestId('room-abandon').click();
    await ana.page.getByTestId('room-abandon-confirm').click();
    await ana.page.getByTestId('room-view-record').click(); // «Mi récord» desde el fin de partida
    await expect(ana.page.getByTestId('record-stars')).toHaveAttribute('aria-label', /^1 estrella,/);
    await expect(ana.page.getByTestId('record-total')).toHaveText('1');
    await expect(ana.page.getByTestId('record-match')).toHaveCount(1);
    await ana.page.getByTestId('record-ranking').click();
    await expect(ana.page.getByTestId('ranking-row')).toHaveCount(2);
    const mine = ana.page.locator('[data-testid="ranking-row"]', { hasText: 'ana' }).first();
    await expect(mine.getByTestId('ranking-wins')).toHaveText('1');
    await ana.page.getByTestId('ranking-history').click();
    await expect(ana.page.getByTestId('history-row')).toHaveCount(1);
    await expect(ana.page.getByTestId('history-row')).toHaveAttribute('data-result', 'win');

    await ana.context.close();
    await beto.context.close();
  });

  test('enlace /sala/<código> entra solo tras iniciar sesión y salir vuelve al juego local', async ({ browser }) => {
    const sim = create_sim_backend();
    sim.seed_user('carla', clave);
    sim.seed_user('dani', clave);
    const carla_token = ((await sim.handle(null, 'POST', '/api/auth/login', { usuario: 'carla', clave })) as { access_token: string }).access_token;
    const { code } = (await sim.handle(carla_token, 'POST', '/api/rooms', {})) as { code: string };

    const dani = await open(browser, sim, `/sala/${code}`);
    await expect(dani.page.getByTestId('auth-screen')).toBeVisible(); // la ruta abre el modo online y pide acceso
    await dani.page.getByTestId('auth-usuario').fill('dani');
    await dani.page.getByTestId('auth-clave').fill(clave);
    await dani.page.getByTestId('auth-submit').click();
    await expect(dani.page.getByTestId('online-room')).toHaveAttribute('data-status', 'placing');
    await dani.page.getByTestId('auto-deploy-button').click();
    await dani.page.getByTestId('start-battle-button').click();
    await dani.page.getByTestId('room-abandon').click();
    await dani.page.getByTestId('room-abandon-confirm').click();
    await dani.page.getByTestId('room-back-lobby').click();
    await dani.page.getByTestId('lobby-exit').click();
    await dani.page.getByTestId('online-menu-exit').click();
    await expect(dani.page.getByTestId('mode-menu')).toBeVisible();
    await expect(dani.page.getByTestId('screen-map')).toBeVisible();
    await dani.context.close();
  });

  test('enlace /invitar/<código> sin sesión: inicia sesión, vuelve a la invitación y agrega al amigo', async ({ browser }) => {
    const sim = create_sim_backend();
    sim.seed_user('fede', clave);
    const fede_token = ((await sim.handle(null, 'POST', '/api/auth/login', { usuario: 'fede', clave })) as { access_token: string }).access_token;
    const card = (await sim.handle(fede_token, 'GET', '/api/friends')) as { my_code: string };

    const gus = await open(browser, sim, `/invitar/${card.my_code}`);
    await expect(gus.page.getByTestId('invite-login-required')).toBeVisible();
    await gus.page.getByTestId('invite-login').click();
    await gus.page.getByTestId('auth-tab-registro').click();
    await gus.page.getByTestId('auth-usuario').fill('gus');
    await gus.page.getByTestId('auth-clave').fill(clave);
    await gus.page.getByTestId('auth-submit').click();
    await expect(gus.page.getByTestId('invite-screen')).toContainText('fede');
    await gus.page.getByTestId('invite-accept').click();
    await expect(gus.page.getByTestId('invite-screen')).toContainText('Solicitud enviada');
    await gus.context.close();
  });

  test('errores reales: credenciales inválidas y espera de un 429 con retry_after_s', async ({ browser }) => {
    const sim = create_sim_backend();
    sim.seed_user('erika', clave);
    const p = await open(browser, sim);
    await p.page.getByTestId('mode-online').click();
    for (let n = 0; n < 3; n += 1) {
      await p.page.getByTestId('auth-usuario').fill('erika');
      await p.page.getByTestId('auth-clave').fill('Mala-clave-99');
      await p.page.getByTestId('auth-submit').click();
      await expect(p.page.getByTestId('auth-error')).toContainText(/incorrectos|Demasiados/);
    }
    await p.page.getByTestId('auth-submit').click().catch(() => undefined);
    await expect(p.page.getByTestId('auth-retry')).toBeVisible();
    expect(Number(await p.page.getByTestId('auth-retry').getAttribute('data-seconds'))).toBeGreaterThan(0);
    await p.context.close();
  });
});
