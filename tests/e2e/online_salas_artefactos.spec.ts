import { expect, test, type Page } from '@playwright/test';
import { api_error } from '../../src/online/http';
import { create_fixed_fleet, create_fixed_player_fleet } from '../../src/engine/fleet';
import { board_to_ships } from '../../src/online/rooms/fleet_codec';
import { create_mock_rooms_server } from '../../src/online/rooms/mock_rooms_api';
import { create_sim_backend, type sim_backend } from '../../src/online/app/sim_backend';
import { battle_ready, open_player, peek, status, users } from './online_helpers';

/** Salas «artefactos» y Desvío con dos navegadores (390 px, móvil primero) sobre el servidor simulado. */
const movil = { width: 390, height: 844 };
const sin_desborde = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.describe('Salas artefactos', () => {
  test.setTimeout(90_000);

  test('selector (por defecto Clásica), regla antes de unirse, Mi equipo y panel de artículos visibles para ambos', async ({ browser }) => {
    const server = create_mock_rooms_server({ first_turn: 'guest', desvio_stock: (id) => (id === 'ana' ? 1 : 0) });
    const ana = await open_player(browser, server, 'ana', { viewport: movil });
    await expect(ana.page.getByTestId('lobby-rules-clasica')).toBeChecked();
    expect(await sin_desborde(ana.page)).toBe(true);
    // Teclado: el grupo de radios se maneja con flechas.
    await ana.page.getByTestId('lobby-rules-clasica').focus();
    await ana.page.keyboard.press('ArrowDown');
    await expect(ana.page.getByTestId('lobby-rules-artefactos')).toBeChecked();
    await ana.page.getByTestId('lobby-create-room').click();
    const code = ((await ana.page.getByTestId('lobby-code').textContent()) ?? '').trim();
    await expect(ana.page.getByTestId('lobby-created-rules')).toContainText('Artefactos');
    await ana.page.getByTestId('lobby-enter-room').click();

    // Invitado: escribe el código y ve la regla antes de entrar.
    const beto = await open_player(browser, server, 'beto', { viewport: movil });
    await beto.page.getByTestId('lobby-join-input').fill(code);
    await beto.page.getByTestId('lobby-join-button').click();
    await expect(beto.page.getByTestId('lobby-join-preview-regla')).toContainText('Artefactos');
    expect(peek(server, 'ana', code).opponent).toBeNull(); // todavía no se unió
    await beto.page.getByTestId('lobby-join-preview-confirmar').click();
    await expect(status(beto)).toHaveAttribute('data-status', 'placing');

    // «Mi equipo»: ana tiene Desvío; beto no (Desvío deshabilitado).
    await expect(ana.page.getByTestId('room-equipo-desvio')).toBeEnabled();
    await expect(beto.page.getByTestId('room-equipo-desvio')).toBeDisabled();
    await expect(beto.page.getByTestId('room-equipo-desvio-estado')).toContainText('No tiene Desvío');
    await ana.page.getByTestId('room-equipo-desvio').check();
    await ana.page.getByTestId('auto-deploy-button').click();
    await ana.page.getByTestId('start-battle-button').click();
    await expect(beto.page.getByTestId('loadout-opponent')).toHaveAttribute('data-item', 'desvio'); // antes de empezar
    await expect(beto.page.getByTestId('loadout-opponent-cargas')).toContainText('2 de 2');
    await beto.page.getByTestId('auto-deploy-button').click();
    await beto.page.getByTestId('start-battle-button').click();
    await expect(status(ana)).toHaveAttribute('data-status', 'battle');
    await expect(ana.page.getByTestId('loadout-me')).toHaveAttribute('data-item', 'desvio');
    await expect(beto.page.getByTestId('loadout-me')).toContainText('Sin artículo');
    await expect(beto.page.getByTestId('loadout-opponent')).toHaveAttribute('data-charges', '2');
    expect(await sin_desborde(ana.page)).toBe(true);
    expect(await sin_desborde(beto.page)).toBe(true);
    await ana.context.close();
    await beto.context.close();
  });

  test('sala clásica: sin selector de equipo, sin panel ni registro de artefactos', async ({ browser }) => {
    const server = create_mock_rooms_server({ first_turn: 'host' });
    const { ana, beto } = await battle_ready(browser, server);
    for (const p of [ana, beto]) {
      await expect(p.page.getByTestId('room-loadouts')).toHaveCount(0);
      await expect(p.page.getByTestId('online-battle-log')).toHaveCount(0);
      await expect(p.page.getByTestId('room-rules')).toHaveCount(0);
    }
    await ana.context.close();
    await beto.context.close();
  });

  test('not_owned al confirmar: mensaje claro y la sala sigue en despliegue', async ({ browser }) => {
    let existencias = 1;
    const server = create_mock_rooms_server({ first_turn: 'host', desvio_stock: () => existencias });
    const { code } = server.handle(users.ana, 'POST', '/api/rooms', { rules: 'artefactos' }) as { code: string };
    server.handle(users.beto, 'POST', '/api/rooms/join', { code });
    const ana = await open_player(browser, server, 'ana', { sala: code, viewport: movil });
    await ana.page.getByTestId('room-equipo-desvio').check();
    existencias = 0; // se agota antes de confirmar
    await ana.page.getByTestId('auto-deploy-button').click();
    await ana.page.getByTestId('start-battle-button').click();
    await expect(ana.page.getByTestId('room-action-error')).toContainText('Sin artículo');
    expect(peek(server, 'ana', code).my_ready).toBe(false);
    await ana.page.getByTestId('room-equipo-ninguno').check();
    await ana.page.getByTestId('start-battle-button').click();
    await expect(ana.page.getByTestId('room-waiting-opponent')).toBeVisible();
    await ana.context.close();
  });

  test('Desvío visible para ambos sin revelar la flota: cayó en X, la apuntada sigue libre', async ({ browser }) => {
    const server = create_mock_rooms_server({ first_turn: 'guest', desvio_stock: () => 1 });
    const { code } = server.handle(users.ana, 'POST', '/api/rooms', { rules: 'artefactos' }) as { code: string };
    server.handle(users.beto, 'POST', '/api/rooms/join', { code });
    server.handle(users.ana, 'POST', '/api/rooms/ready', { code, ships: board_to_ships(create_fixed_fleet()), item: 'desvio' });
    server.handle(users.beto, 'POST', '/api/rooms/ready', { code, ships: board_to_ships(create_fixed_player_fleet()) });
    const ana = await open_player(browser, server, 'ana', { sala: code, viewport: movil });
    const beto = await open_player(browser, server, 'beto', { sala: code, viewport: movil });
    await expect(beto.page.getByTestId('online-turn-indicator')).toHaveAttribute('data-turn', 'mine');
    await expect(beto.page.getByTestId('loadout-opponent')).toHaveAttribute('data-item', 'desvio'); // antes del primer disparo
    await beto.page.getByTestId('enemy-cell-A1').click(); // A1 es un buque de ana
    const tirador = beto.page.getByTestId('online-deflect-text');
    await expect(tirador).toContainText('¡Desvío!');
    const cae = (await tirador.getAttribute('data-cell'))!;
    expect(cae).not.toBe('A1');
    await expect(tirador).toContainText(`cayó en ${cae}`);
    await expect(beto.page.getByTestId('enemy-cell-A1')).toHaveAttribute('data-state', 'unknown');
    await expect(beto.page.getByTestId(`enemy-cell-${cae}`)).not.toHaveAttribute('data-state', 'unknown');
    await expect(beto.page.getByTestId('battle-log-line').first()).toHaveAttribute('data-deflected', 'true');
    // Defensor: mismo resultado, cargas restantes y su flota intacta en A1.
    const defensor = ana.page.getByTestId('online-deflect-text');
    await expect(defensor).toContainText(`cayó en ${cae}`);
    await expect(defensor).toContainText('quedan 1');
    await expect(ana.page.getByTestId('loadout-me-cargas')).toContainText('1 de 2');
    await expect(beto.page.getByTestId('loadout-opponent-cargas')).toContainText('1 de 2');
    await expect(ana.page.getByTestId('ally-cell-A1')).not.toHaveAttribute('data-state', /hit|sunk/);
    // Nunca se envía la flota del rival al navegador de beto.
    await expect(beto.page.locator('[data-testid^="enemy-cell-"][data-state="ship"]')).toHaveCount(0);
    const fugas = peek(server, 'beto', code);
    expect(fugas.opponent_ships).toBeNull();
    expect(fugas.shots).toHaveLength(1);
    expect(await sin_desborde(beto.page)).toBe(true);
    expect(await sin_desborde(ana.page)).toBe(true);
    await ana.context.close();
    await beto.context.close();
  });
});

const clave = 'Zorro-Azul-42';
async function abrir(page: Page, sim: sim_backend, url = '/?test_mode=true&online=on&online_api=fetch&poll=300') {
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const token = (await request.headerValue('authorization'))?.replace('Bearer ', '') ?? null;
    const u = new URL(request.url());
    let body: unknown;
    try {
      body = request.postDataJSON();
    } catch {
      body = undefined;
    }
    try {
      const data = await sim.handle(token, request.method() as 'GET' | 'POST' | 'DELETE', u.pathname + u.search, body);
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data ?? {}) });
    } catch (e) {
      if (e instanceof api_error) return route.fulfill({ status: e.status, contentType: 'application/json', body: JSON.stringify({ error: { code: e.code, message: e.message } }) });
      return route.abort('internetdisconnected');
    }
  });
  await page.goto(url);
}
async function registrar(page: Page, usuario: string) {
  await page.getByTestId('mode-online').click();
  await page.getByTestId('auth-tab-registro').click();
  await page.getByTestId('auth-usuario').fill(usuario);
  await page.getByTestId('auth-clave').fill(clave);
  await page.getByTestId('auth-submit').click();
  await expect(page.getByTestId('online-menu')).toBeVisible();
}

test.describe('Artefactos: historial aparte y práctica', () => {
  test.use({ viewport: movil });

  test('pestaña Partidas: lista las salas artefactos aparte, con aviso y sin desbordes', async ({ page }) => {
    const sim = create_sim_backend();
    await abrir(page, sim);
    await registrar(page, 'capitana');
    sim.artefactos_de('capitana')!.state.partidas.push({ room_id: 'SALA01', won: true, finished_at: Date.now(), shots: 12, hits: 5, opponent_shots: 9, opponent_hits: 3, opponent_nickname: 'marino' });
    await page.getByTestId('online-menu-artifacts').click();
    await page.getByTestId('artefactos-tab-partidas').click();
    await expect(page.getByTestId('partidas-aviso')).toContainText('No cuentan');
    await expect(page.getByTestId('partida')).toHaveCount(1);
    await expect(page.getByTestId('partida')).toContainText('Victoria contra marino');
    expect(await sin_desborde(page)).toBe(true);
    await page.getByTestId('artefactos-volver').click();
    await page.getByTestId('online-menu-record').click(); // «Mi récord» no sabe de esas partidas
    await expect(page.getByTestId('online-view')).toHaveAttribute('data-view', 'record');
  });

  test('práctica contra la computadora: ofrece Desvío solo con el artículo, avisa y no consume', async ({ page }) => {
    const sim = create_sim_backend();
    await abrir(page, sim);
    await registrar(page, 'almirante2');
    sim.artefactos_de('almirante2')!.state.inventory.set('desvio', 1);
    await page.getByTestId('online-menu-exit').click();
    await page.getByTestId('country-brazil').click();
    await page.getByTestId('deploy-fleet-button').click();
    await expect(page.getByTestId('practica-desvio-aviso')).toContainText('no consume');
    await page.getByTestId('practica-desvio-usar').check();
    await page.getByTestId('start-battle-button').click();
    await expect(page.getByTestId('practica-banner')).toContainText('no consume ni da premios');
    await expect(page.getByTestId('practica-cargas')).toContainText('2 cargas');
    expect(sim.artefactos_de('almirante2')!.state.inventory.get('desvio')).toBe(1);
    expect(await sin_desborde(page)).toBe(true);
  });

  test('sin sesión el juego local no ofrece artículos', async ({ page }) => {
    await page.goto('/?test_mode=true');
    await page.getByTestId('country-brazil').click();
    await page.getByTestId('deploy-fleet-button').click();
    await expect(page.getByTestId('practica-desvio')).toHaveCount(0);
    await page.getByTestId('start-battle-button').click();
    await expect(page.getByTestId('screen-battle')).toBeVisible();
    await expect(page.getByTestId('practica-banner')).toHaveCount(0);
  });
});
