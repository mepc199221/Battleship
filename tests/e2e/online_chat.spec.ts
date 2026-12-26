import { expect, test } from '@playwright/test';
import { create_fixed_fleet, create_fixed_player_fleet } from '../../src/engine/fleet';
import { board_to_ships } from '../../src/online/rooms/fleet_codec';
import { create_mock_rooms_server, type mock_rooms_server } from '../../src/online/rooms/mock_rooms_api';
import { battle_ready, open_player, users, type player } from './online_helpers';

/** E2E del chat de sala con dos contextos de navegador (ver online_helpers.ts). */

const messages = (p: player) => p.page.getByTestId('chat-message');
const bodies = (p: player) => p.page.getByTestId('chat-message-body');

async function say(p: player, text: string): Promise<void> {
  await p.page.getByTestId('chat-input').fill(text);
  await p.page.getByTestId('chat-send').click();
}

const post_as = (server: mock_rooms_server, name: string, code: string, body: string) => server.handle(users[name], 'POST', '/api/rooms/chat', { code, body });

test.describe('Chat de sala con dos navegadores', () => {
  test.setTimeout(60_000);

  test('los dos jugadores intercambian mensajes en menos de 2 s, también tras terminar la partida', async ({ browser }) => {
    const server = create_mock_rooms_server({ first_turn: 'host' });
    const { ana, beto, code } = await battle_ready(browser, server);
    await say(ana, '¡Buen disparo, General!');
    await expect(bodies(beto).filter({ hasText: '¡Buen disparo, General!' })).toBeVisible({ timeout: 2000 });
    await expect(messages(beto).first()).toHaveAttribute('data-sender', 'other');
    await expect(messages(ana).first()).toHaveAttribute('data-sender', 'me');
    await say(beto, 'Gracias, ahora te toca');
    await expect(bodies(ana).filter({ hasText: 'Gracias, ahora te toca' })).toBeVisible({ timeout: 2000 });

    server.handle(users.beto, 'POST', '/api/rooms/abandon', { code });
    await expect(ana.page.getByTestId('room-endgame')).toBeVisible();
    server.advance(1500);
    await say(ana, 'Buena partida');
    await expect(bodies(beto).filter({ hasText: 'Buena partida' })).toBeVisible({ timeout: 2000 });
    await ana.context.close();
    await beto.context.close();
  });

  test('límites: contador de 280, mensaje vacío, dos mensajes rápidos en menos de 1 s y tope por minuto', async ({ browser }) => {
    const server = create_mock_rooms_server({ first_turn: 'host' });
    const { ana, beto, code } = await battle_ready(browser, server);

    await ana.page.getByTestId('chat-input').fill('x'.repeat(281));
    await expect(ana.page.getByTestId('chat-counter')).toHaveAttribute('data-over', 'true');
    await expect(ana.page.getByTestId('chat-counter')).toContainText('281/280');
    await ana.page.getByTestId('chat-send').click();
    await expect(ana.page.getByTestId('chat-notice')).toContainText('280');
    await expect(messages(ana)).toHaveCount(0);

    await ana.page.getByTestId('chat-input').fill('x'.repeat(280));
    await expect(ana.page.getByTestId('chat-counter')).toHaveAttribute('data-over', 'false');
    await ana.page.getByTestId('chat-send').click();
    await expect(messages(ana)).toHaveCount(1);
    server.advance(1500);

    await ana.page.getByTestId('chat-input').fill('   ');
    await ana.page.getByTestId('chat-send').click();
    await expect(ana.page.getByTestId('chat-notice')).toContainText('Escriba algo');

    // Mensajes rápidos: el segundo, a menos de 1 s del primero, se rechaza con aviso visible.
    await ana.page.getByTestId('chat-quick-0').click();
    await expect(messages(ana)).toHaveCount(2);
    await ana.page.getByTestId('chat-quick-1').click();
    await expect(ana.page.getByTestId('chat-notice')).toContainText('demasiado rápido');
    await expect(messages(ana)).toHaveCount(2);
    await expect(messages(beto)).toHaveCount(2);
    server.advance(1500); // el límite se recupera
    await ana.page.getByTestId('chat-quick-1').click();
    await expect(messages(ana)).toHaveCount(3);

    // 20 mensajes en el último minuto: el siguiente se rechaza aunque haya pasado más de 1 s.
    for (let i = 0; i < 17; i++) {
      server.advance(1100);
      post_as(server, 'ana', code, `relleno ${i}`);
    }
    server.advance(1100);
    await ana.page.getByTestId('chat-input').fill('uno más');
    await ana.page.getByTestId('chat-send').click();
    await expect(ana.page.getByTestId('chat-notice')).toContainText('demasiado rápido');
    await ana.context.close();
    await beto.context.close();
  });

  test('el HTML se ve como texto y no se ejecuta', async ({ browser }) => {
    const server = create_mock_rooms_server({ first_turn: 'host' });
    const { ana, beto } = await battle_ready(browser, server);
    const payload = '<img src=x onerror="window.__pwned=1"><script>window.__pwned=2</script>';
    await say(ana, payload);
    await expect(bodies(beto).filter({ hasText: payload })).toBeVisible({ timeout: 2000 });
    await expect(bodies(ana).filter({ hasText: payload })).toBeVisible();
    for (const p of [ana, beto]) {
      await expect(p.page.locator('[data-testid="chat-panel"] img, [data-testid="chat-panel"] script')).toHaveCount(0);
      expect(await p.page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
    }
    await ana.context.close();
    await beto.context.close();
  });

  test('silenciar es local y reversible; reportar confirma y no aparece en mensajes propios', async ({ browser }) => {
    const server = create_mock_rooms_server({ first_turn: 'host' });
    const { ana, beto, code } = await battle_ready(browser, server);
    await say(ana, 'primer mensaje');
    await expect(bodies(beto).filter({ hasText: 'primer mensaje' })).toBeVisible();

    // Reportar: solo mensajes ajenos.
    await expect(ana.page.locator('[data-testid^="chat-report-"]')).toHaveCount(0);
    const id = await messages(beto).first().getAttribute('data-message-id');
    await beto.page.getByTestId(`chat-report-${id}`).click();
    await beto.page.getByTestId('chat-report-reason').selectOption('Spam');
    await beto.page.getByTestId('chat-report-confirm').click();
    await expect(beto.page.getByTestId('chat-report-sent')).toContainText('Reporte enviado');
    await beto.page.getByTestId('chat-report-close').click();

    // Silenciar: beto deja de ver a ana; ana sigue viendo a beto y no recibe aviso.
    await beto.page.getByTestId('chat-mute-toggle').click();
    await expect(beto.page.getByTestId('chat-panel')).toHaveAttribute('data-muted', 'true');
    await expect(messages(beto)).toHaveCount(0);
    server.advance(1500);
    await say(ana, 'sigues ahí?');
    await expect(bodies(ana).filter({ hasText: 'sigues ahí?' })).toBeVisible();
    await say(beto, 'te oigo pero no te veo');
    await expect(bodies(ana).filter({ hasText: 'te oigo pero no te veo' })).toBeVisible({ timeout: 2000 });
    await expect(ana.page.getByTestId('chat-panel')).toHaveAttribute('data-muted', 'false');
    await expect(bodies(beto).filter({ hasText: 'sigues ahí?' })).toHaveCount(0);

    // El silencio se recuerda tras recargar, y al quitarlo vuelven los mensajes.
    await beto.page.reload();
    await expect(beto.page.getByTestId('chat-panel')).toHaveAttribute('data-muted', 'true');
    await beto.page.getByTestId('chat-mute-toggle').click();
    await expect(bodies(beto).filter({ hasText: 'sigues ahí?' })).toBeVisible();
    expect(server.inspect(code)?.messages).toBe(3);
    await ana.context.close();
    await beto.context.close();
  });

  test('reconexión: recupera el historial al recargar y los mensajes perdidos al volver la red', async ({ browser }) => {
    const server = create_mock_rooms_server({ first_turn: 'host' });
    const { ana, beto, code } = await battle_ready(browser, server);
    await say(ana, 'antes de caerme');
    await expect(bodies(beto).filter({ hasText: 'antes de caerme' })).toBeVisible();

    await beto.page.reload();
    await expect(bodies(beto).filter({ hasText: 'antes de caerme' })).toBeVisible();

    server.set_network('beto', false);
    await expect(beto.page.getByTestId('chat-offline')).toBeVisible();
    server.advance(1500);
    post_as(server, 'ana', code, 'mensaje mientras no estabas');
    server.set_network('beto', true);
    await expect(beto.page.getByTestId('chat-offline')).toHaveCount(0);
    await expect(bodies(beto).filter({ hasText: 'mensaje mientras no estabas' })).toBeVisible();
    await ana.context.close();
    await beto.context.close();
  });

  test('móvil 390 px: panel plegable durante la batalla, sin desborde aunque el mensaje no tenga espacios', async ({ browser }) => {
    const server = create_mock_rooms_server({ first_turn: 'host' });
    const { code } = server.handle(users.ana, 'POST', '/api/rooms', {}) as { code: string };
    server.handle(users.beto, 'POST', '/api/rooms/join', { code });
    server.handle(users.ana, 'POST', '/api/rooms/ready', { code, ships: board_to_ships(create_fixed_fleet()) });
    server.handle(users.beto, 'POST', '/api/rooms/ready', { code, ships: board_to_ships(create_fixed_player_fleet()) });
    post_as(server, 'ana', code, 'W'.repeat(280));

    const beto = await open_player(browser, server, 'beto', { sala: code, viewport: { width: 390, height: 800 } });
    await expect(beto.page.getByTestId('room-battle')).toBeVisible();
    await expect(beto.page.getByTestId('chat-panel')).toHaveAttribute('data-collapsed', 'true'); // plegado: el tablero manda
    await expect(beto.page.getByTestId('chat-input')).toHaveCount(0);
    await beto.page.getByTestId('chat-collapse').click();
    await expect(beto.page.getByTestId('chat-input')).toBeVisible();
    await expect(bodies(beto)).toHaveCount(1);
    expect(await beto.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const input = await beto.page.getByTestId('chat-input').boundingBox();
    expect(input!.x + input!.width).toBeLessThanOrEqual(390);
    await beto.context.close();
  });
});
