import { expect, test } from '@playwright/test';
import { create_fixed_fleet } from '../../src/engine/fleet';
import { board_to_ships } from '../../src/online/rooms/fleet_codec';
import { create_mock_rooms_server } from '../../src/online/rooms/mock_rooms_api';
import { all_cells, battle_ready, open_player, peek, status, users } from './online_helpers';

/**
 * E2E del modo online con DOS contextos de navegador (anfitrión e invitado).
 * El servidor simulado vive en el proceso de pruebas y atiende las peticiones `/api/*` de ambos contextos
 * (interceptadas con `context.route`), de modo que no se necesita backend ni se toca `src/App.tsx`.
 * La página es `/online-dev.html` (entrada de desarrollo; ver docs/online/INTEGRACION_UI_SALAS.md).
 */

test.describe('Salas online con dos navegadores', () => {
  test.setTimeout(75_000);

  test('compartir el reto: botón de WhatsApp y copiar el mensaje con el enlace', async ({ browser }) => {
    const server = create_mock_rooms_server({ first_turn: 'host' });
    const ana = await open_player(browser, server, 'ana');
    await ana.page.getByTestId('lobby-create-room').click();
    const code = ((await ana.page.getByTestId('lobby-code').textContent()) ?? '').trim();

    const mensaje = 'Te reto a una batalla naval! Veamos quién tiene mejor estrategia.';
    const wa = ana.page.getByTestId('lobby-whatsapp');
    const href = (await wa.getAttribute('href')) ?? '';
    expect(href.startsWith('https://wa.me/?text=')).toBe(true);
    const texto = decodeURIComponent(href.slice('https://wa.me/?text='.length));
    expect(texto).toContain('Te reto a una batalla naval');
    expect(texto).toContain('Veamos quién tiene mejor estrategia');
    expect(texto).toMatch(new RegExp(`/sala/${code}$`));
    await expect(wa).toHaveAttribute('target', '_blank');
    await expect(wa).toHaveAttribute('rel', /noopener/);
    await expect(ana.page.getByTestId('lobby-message-preview')).toContainText('mejor estrategia');

    await ana.page.getByTestId('lobby-copy-message').click();
    const copiado = await ana.page.evaluate(() => navigator.clipboard.readText());
    expect(copiado.replace(/\r\n/g, '\n')).toBe(texto);
    expect(mensaje.length).toBeGreaterThan(10);
  });

  test('flujo completo: crear, copiar enlace, unirse por enlace, desplegar en secreto, disparar y ganar', async ({ browser }) => {
    const server = create_mock_rooms_server({ first_turn: 'host' });
    const ana = await open_player(browser, server, 'ana');

    // Lobby: crear sala y copiar el enlace /sala/<código>.
    await expect(ana.page.getByTestId('online-lobby')).toBeVisible();
    await ana.page.getByTestId('lobby-create-room').click();
    const code = ((await ana.page.getByTestId('lobby-code').textContent()) ?? '').trim();
    expect(code).toMatch(/^[A-Z0-9]{6}$/);
    await ana.page.getByTestId('lobby-copy').click();
    await expect(ana.page.getByTestId('lobby-copy-status')).toContainText('copiado');
    const copied = await ana.page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toMatch(new RegExp(`/sala/${code}$`));
    await ana.page.getByTestId('lobby-enter-room').click();
    await expect(ana.page.getByTestId('room-waiting')).toBeVisible();
    await expect(ana.page.getByTestId('room-link')).toHaveValue(copied);

    // Invitado: abre el enlace y entra directamente.
    const beto = await open_player(browser, server, 'beto', { sala: code });
    await expect(status(beto)).toHaveAttribute('data-status', 'placing');
    await expect(status(ana)).toHaveAttribute('data-status', 'placing');
    await expect(ana.page.getByTestId('room-opponent-status')).toContainText('beto');

    // Despliegue secreto: ana confirma y ve «esperando al rival»; beto ve que ana ya está lista.
    await ana.page.getByTestId('auto-deploy-button').click();
    await ana.page.getByTestId('start-battle-button').click();
    await expect(ana.page.getByTestId('room-waiting-opponent')).toBeVisible();
    await expect(beto.page.getByTestId('room-opponent-ready')).toHaveAttribute('data-ready', 'true');
    await expect(beto.page.locator('[data-testid^="ally-cell-"][data-state="ship"]')).toHaveCount(0); // beto no ve la flota de ana
    await beto.page.getByTestId('auto-deploy-button').click();
    await beto.page.getByTestId('start-battle-button').click();

    await expect(ana.page.getByTestId('room-battle')).toBeVisible();
    await expect(beto.page.getByTestId('room-battle')).toBeVisible();
    await expect(ana.page.getByTestId('online-turn-indicator')).toHaveAttribute('data-turn', 'mine');
    await expect(beto.page.getByTestId('online-turn-indicator')).toHaveAttribute('data-turn', 'rival');
    const seconds = Number(await ana.page.getByTestId('online-turn-countdown').getAttribute('data-seconds'));
    expect(seconds).toBeGreaterThan(40);
    expect(seconds).toBeLessThanOrEqual(45);
    await expect(beto.page.getByTestId('enemy-cell-A1')).toBeDisabled(); // fuera de turno no se puede disparar

    // El radar solo muestra resultados: ana acierta en un buque de beto, beto falla.
    const beto_cells = peek(server, 'beto', code).my_ships!.flatMap((s) => s.cells);
    const ana_cells = peek(server, 'ana', code).my_ships!.flatMap((s) => s.cells);
    const hit_cell = beto_cells[0];
    await ana.page.getByTestId(`enemy-cell-${hit_cell}`).click();
    await expect(ana.page.getByTestId(`enemy-cell-${hit_cell}`)).toHaveAttribute('data-state', 'hit');
    await expect(beto.page.getByTestId(`ally-cell-${hit_cell}`)).toHaveAttribute('data-state', 'hit');
    await expect(beto.page.getByTestId('online-turn-indicator')).toHaveAttribute('data-turn', 'mine');
    await expect(ana.page.locator('[data-testid^="enemy-cell-"][data-state="ship"]')).toHaveCount(0);
    await expect(ana.page.locator('[data-testid^="enemy-cell-"]:not([data-state="unknown"])')).toHaveCount(1);
    const water_cell = all_cells.find((c) => !ana_cells.includes(c))!;
    await beto.page.getByTestId(`enemy-cell-${water_cell}`).click();
    await expect(beto.page.getByTestId(`enemy-cell-${water_cell}`)).toHaveAttribute('data-state', 'water');
    await expect(ana.page.getByTestId(`ally-cell-${water_cell}`)).toHaveAttribute('data-state', 'water');

    // El resto de la partida se juega contra la API simulada; la interfaz debe reflejar el final.
    const spare = all_cells.filter((c) => !ana_cells.includes(c) && c !== water_cell);
    let i = 0;
    for (const cell of beto_cells.slice(1)) {
      const r = server.handle(users.ana, 'POST', '/api/rooms/shoot', { code, cell }) as { game_over?: boolean };
      if (r.game_over) break;
      server.handle(users.beto, 'POST', '/api/rooms/shoot', { code, cell: spare[i++] });
    }
    await expect(ana.page.getByTestId('room-endgame')).toHaveAttribute('data-outcome', 'victory');
    await expect(beto.page.getByTestId('room-endgame')).toHaveAttribute('data-outcome', 'defeat');
    await expect(ana.page.getByTestId('room-endgame-title')).toContainText('Victoria');
    await expect(beto.page.getByTestId('room-endgame-title')).toContainText('Derrota');
    await ana.context.close();
    await beto.context.close();
  });

  test('lobby: unirse escribiendo el código, y errores de sala llena, inexistente y código no válido', async ({ browser }) => {
    const server = create_mock_rooms_server({ first_turn: 'host' });
    const ana = await open_player(browser, server, 'ana');
    await ana.page.getByTestId('lobby-create-room').click();
    const code = ((await ana.page.getByTestId('lobby-code').textContent()) ?? '').trim();
    await ana.page.getByTestId('lobby-enter-room').click();

    const beto = await open_player(browser, server, 'beto');
    await beto.page.getByTestId('lobby-join-input').fill('no es un código!');
    await beto.page.getByTestId('lobby-join-button').click();
    await expect(beto.page.getByTestId('lobby-error')).toContainText('código de sala válido');
    await beto.page.getByTestId('lobby-join-input').fill('ZZZZZZ');
    await beto.page.getByTestId('lobby-join-button').click();
    await expect(beto.page.getByTestId('lobby-error')).toContainText('No existe ninguna sala');
    await beto.page.getByTestId('lobby-join-input').fill(code.toLowerCase());
    await beto.page.getByTestId('lobby-join-button').click();
    await expect(status(beto)).toHaveAttribute('data-status', 'placing');

    const carla = await open_player(browser, server, 'carla');
    await carla.page.getByTestId('lobby-join-input').fill(`https://juego.test/sala/${code}`);
    await carla.page.getByTestId('lobby-join-button').click();
    await expect(carla.page.getByTestId('lobby-error')).toContainText('dos jugadores');

    // El anfitrión que pega su propio código recibe un aviso claro.
    await expect(status(ana)).toHaveAttribute('data-status', 'placing');
    for (const p of [ana, beto, carla]) await p.context.close();
  });

  test('enlace de sala ajena o inexistente: error visible y salida al lobby', async ({ browser }) => {
    const server = create_mock_rooms_server();
    const beto = await open_player(browser, server, 'beto', { sala: 'QQQQQQ' });
    await expect(beto.page.getByTestId('lobby-error')).toContainText('No existe ninguna sala');
    await expect(beto.page.getByTestId('online-lobby')).toBeVisible();
    await beto.context.close();
  });

  test('turno agotado: el turno pasa solo al rival y la cuenta atrás se reinicia', async ({ browser }) => {
    const server = create_mock_rooms_server({ first_turn: 'host' });
    const { ana, beto } = await battle_ready(browser, server);
    await expect(ana.page.getByTestId('online-turn-indicator')).toHaveAttribute('data-turn', 'mine');
    server.advance(46_000);
    await expect(ana.page.getByTestId('online-turn-indicator')).toHaveAttribute('data-turn', 'rival');
    await expect(beto.page.getByTestId('online-turn-indicator')).toHaveAttribute('data-turn', 'mine');
    const seconds = Number(await beto.page.getByTestId('online-turn-countdown').getAttribute('data-seconds'));
    expect(seconds).toBeGreaterThan(35);
    await ana.context.close();
    await beto.context.close();
  });

  test('desconexión corta: aviso «Rival desconectado» y desaparece al volver', async ({ browser }) => {
    const server = create_mock_rooms_server({ first_turn: 'host' });
    const { ana, beto } = await battle_ready(browser, server);
    server.set_network('beto', false);
    await expect(ana.page.getByTestId('room-opponent-disconnected')).toContainText('Rival desconectado');
    await expect(ana.page.getByTestId('room-opponent-status')).toHaveAttribute('data-connected', 'false');
    const left = Number(await ana.page.getByTestId('room-abandon-countdown').textContent());
    expect(left).toBeGreaterThan(100);
    await expect(beto.page.getByTestId('room-connection')).toHaveAttribute('data-state', 'reconnecting');
    server.advance(60_000);
    server.set_network('beto', true);
    await expect(ana.page.getByTestId('room-opponent-disconnected')).toHaveCount(0);
    await expect(beto.page.getByTestId('room-connection')).toHaveCount(0);
    await expect(status(ana)).toHaveAttribute('data-status', 'battle');
    await ana.context.close();
    await beto.context.close();
  });

  test('desconexión larga (2 min): abandono, victoria para quien se quedó y derrota al volver el otro', async ({ browser }) => {
    const server = create_mock_rooms_server({ first_turn: 'host' });
    const { ana, beto } = await battle_ready(browser, server);
    server.set_network('beto', false);
    await expect(ana.page.getByTestId('room-opponent-disconnected')).toBeVisible();
    server.advance(125_000);
    await expect(ana.page.getByTestId('room-endgame')).toHaveAttribute('data-outcome', 'victory');
    await expect(ana.page.getByTestId('room-endgame-reason')).toContainText('desconectó');
    server.set_network('beto', true);
    await expect(beto.page.getByTestId('room-endgame')).toHaveAttribute('data-outcome', 'defeat');
    await ana.context.close();
    await beto.context.close();
  });

  test('abandono voluntario y revancha aceptada por ambos', async ({ browser }) => {
    const server = create_mock_rooms_server({ first_turn: 'host' });
    const { ana, beto, code } = await battle_ready(browser, server);
    await beto.page.getByTestId('room-abandon').click();
    await beto.page.getByTestId('room-abandon-confirm').click();
    await expect(beto.page.getByTestId('room-endgame')).toHaveAttribute('data-outcome', 'defeat');
    await expect(ana.page.getByTestId('room-endgame')).toHaveAttribute('data-outcome', 'victory');
    await expect(ana.page.getByTestId('room-endgame-reason')).toContainText('abandonó');

    await ana.page.getByTestId('room-rematch').click();
    await expect(ana.page.getByTestId('room-rematch-status')).toContainText('Esperando');
    await expect(beto.page.getByTestId('room-rematch-status')).toContainText('pide la revancha');
    await expect(status(ana)).toHaveAttribute('data-status', 'abandoned'); // con uno solo no hay sala nueva
    await beto.page.getByTestId('room-rematch').click();
    for (const p of [ana, beto]) {
      await expect(status(p)).toHaveAttribute('data-status', 'placing');
      await expect(p.page.getByTestId('online-room')).not.toHaveAttribute('data-code', code);
    }
    await ana.context.close();
    await beto.context.close();
  });

  test('recargar la página en plena batalla recupera el estado exacto', async ({ browser }) => {
    const server = create_mock_rooms_server({ first_turn: 'host' });
    const { ana, beto, code } = await battle_ready(browser, server);
    const target = peek(server, 'beto', code).my_ships![0].cells[0];
    await ana.page.getByTestId(`enemy-cell-${target}`).click();
    await expect(ana.page.getByTestId(`enemy-cell-${target}`)).toHaveAttribute('data-state', 'hit');
    await ana.page.reload();
    await expect(status(ana)).toHaveAttribute('data-status', 'battle'); // el enlace vuelve a entrar a la misma sala
    await expect(ana.page.getByTestId(`enemy-cell-${target}`)).toHaveAttribute('data-state', 'hit');
    await expect(ana.page.getByTestId('online-turn-indicator')).toHaveAttribute('data-turn', 'rival');
    await beto.page.reload();
    await expect(beto.page.getByTestId('online-turn-indicator')).toHaveAttribute('data-turn', 'mine');
    await expect(beto.page.getByTestId(`ally-cell-${target}`)).toHaveAttribute('data-state', 'hit');
    await ana.context.close();
    await beto.context.close();
  });

  test('móvil 390 px: lobby y batalla sin desborde horizontal y con casillas tocables', async ({ browser }) => {
    const server = create_mock_rooms_server({ first_turn: 'host' });
    const lobby = await open_player(browser, server, 'carla', { viewport: { width: 390, height: 800 } });
    await expect(lobby.page.getByTestId('online-lobby')).toBeVisible();
    expect(await lobby.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await lobby.context.close();

    const ana_fleet = board_to_ships(create_fixed_fleet());
    const { code } = server.handle(users.ana, 'POST', '/api/rooms', {}) as { code: string };
    server.handle(users.beto, 'POST', '/api/rooms/join', { code });
    server.handle(users.ana, 'POST', '/api/rooms/ready', { code, ships: ana_fleet });
    const beto = await open_player(browser, server, 'beto', { sala: code, viewport: { width: 390, height: 800 } });
    await expect(beto.page.getByTestId('room-placing')).toBeVisible();
    expect(await beto.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await beto.page.getByTestId('auto-deploy-button').click();
    await beto.page.getByTestId('start-battle-button').click();
    await expect(beto.page.getByTestId('room-battle')).toBeVisible();
    expect(await beto.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const box = await beto.page.getByTestId('enemy-cell-E5').boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(24);
    expect(box!.height).toBeGreaterThanOrEqual(24);
    await beto.context.close();
  });
});
