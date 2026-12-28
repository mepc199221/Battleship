import { expect, test } from '@playwright/test';
import { create_mock_rooms_server } from '../../src/online/rooms/mock_rooms_api';
import { battle_ready, open_player, peek, users } from './online_helpers';

/**
 * Eventos de sala por Realtime (simulado en la página con `&rt=fake`, ver dev_entry.tsx): llegan sin esperar al
 * sondeo (respaldo de 60 s) y, caído el canal, el sondeo normal recupera el estado.
 */

type rt_window = { __rt__: { channels: Array<{ emit(event: string, payload: unknown): void; status(status: string): void }> } };
const emit = (page: import('@playwright/test').Page, event: string, payload: unknown) =>
  page.evaluate(([e, p]) => (window as unknown as rt_window).__rt__.channels[0].emit(e as string, p), [event, payload] as const);
const status = (page: import('@playwright/test').Page, value: string) => page.evaluate((v) => (window as unknown as rt_window).__rt__.channels[0].status(v), value);

async function beto_with_realtime(browser: import('@playwright/test').Browser, server: ReturnType<typeof create_mock_rooms_server>, code: string, poll: number) {
  const b = await open_player(browser, server, 'beto', { sala: code, poll, query: 'rt=fake&backup=60000' });
  await expect(b.page.getByTestId('online-turn-indicator')).toHaveAttribute('data-turn', 'rival');
  await expect.poll(() => b.page.evaluate(() => (window as unknown as rt_window).__rt__?.channels.length ?? 0)).toBe(1);
  return b;
}

test.describe('Realtime en la sala', () => {
  test.setTimeout(60_000);

  test('un shot_resolved/turn_changed por Realtime se ve de inmediato, sin esperar al sondeo, y un duplicado es inocuo', async ({ browser }) => {
    const server = create_mock_rooms_server({ first_turn: 'host' });
    const { ana, beto, code } = await battle_ready(browser, server);
    await beto.context.close();
    const b = await beto_with_realtime(browser, server, code, 60_000);
    await status(b.page, 'SUBSCRIBED');

    await ana.page.getByTestId('enemy-cell-A1').click();
    await expect.poll(() => peek(server, 'ana', code).shots.length).toBe(1);
    const shot = peek(server, 'ana', code).shots[0];
    const t0 = Date.now();
    // Cargas con la forma REAL del servidor (sin `code`, `turn_deadline` numérico): el aviso dispara la actualización inmediata.
    await emit(b.page, 'shot_resolved', { type: 'shot_resolved', n: shot.n, shooter_id: shot.shooter_id, cell: shot.cell, result: shot.result, ship_id: null });
    await emit(b.page, 'turn_changed', { type: 'turn_changed', turn_player_id: users.beto.id, turn_deadline: Date.now() + 45_000, reason: 'shot' });
    await expect(b.page.getByTestId('online-turn-indicator')).toHaveAttribute('data-turn', 'mine', { timeout: 3000 });
    test.info().annotations.push({ type: 'medida', description: `Realtime simulado: turno visible en ${Date.now() - t0} ms (respaldo 60 s)` });
    // Duplicados (Realtime + respaldo): no se repite el disparo.
    await emit(b.page, 'shot_resolved', { type: 'shot_resolved', n: shot.n, shooter_id: shot.shooter_id, cell: shot.cell, result: shot.result, ship_id: null });
    await status(b.page, 'SUBSCRIBED');
    await expect(b.page.getByTestId('online-turn-indicator')).toHaveAttribute('data-turn', 'mine');
    expect(peek(server, 'beto', code).shots).toHaveLength(1);
    await ana.context.close();
    await b.context.close();
  });

  test('un aviso de chat por Realtime trae el mensaje de inmediato y no se duplica al repetirse', async ({ browser }) => {
    const server = create_mock_rooms_server({ first_turn: 'host' });
    const { ana, beto, code } = await battle_ready(browser, server);
    await beto.context.close();
    const b = await beto_with_realtime(browser, server, code, 60_000);
    await status(b.page, 'SUBSCRIBED');
    // Ana escribe (el servidor lo guarda) y el servidor avisa por el canal; el aviso real no lleva el mensaje: se pide el historial.
    const caja = ana.page.getByTestId('chat-input');
    if (!(await caja.isVisible().catch(() => false))) await ana.page.getByTestId('chat-collapse').click();
    await caja.fill('hola por realtime');
    await ana.page.getByTestId('chat-send').click();
    const aviso = { type: 'chat', message: { id: 'x', sender_id: users.ana.id, body: 'hola por realtime', created_at: new Date().toISOString() } }; // forma real del servidor
    await emit(b.page, 'chat', aviso);
    await emit(b.page, 'chat', aviso);
    await emit(b.page, 'chat', { ...aviso, code: 'ZZZ999', body: 'otra sala' }); // dice ser de otra sala: se ignora
    await expect(b.page.getByTestId('chat-message-body').filter({ hasText: 'hola por realtime' })).toHaveCount(1, { timeout: 3000 });
    await expect(b.page.getByTestId('chat-message-body').filter({ hasText: 'otra sala' })).toHaveCount(0);
    await ana.context.close();
    await b.context.close();
  });

  test('caído el canal, el sondeo recupera el estado (y con el canal vivo el respaldo lento no lo hace)', async ({ browser }) => {
    const server = create_mock_rooms_server({ first_turn: 'host' });
    const { ana, beto, code } = await battle_ready(browser, server);
    await beto.context.close();
    const b = await beto_with_realtime(browser, server, code, 300);
    await status(b.page, 'SUBSCRIBED');
    await ana.page.getByTestId('enemy-cell-A1').click();
    await expect.poll(() => peek(server, 'ana', code).shots.length).toBe(1);
    await b.page.waitForTimeout(1500); // canal vivo y ningún evento: solo el respaldo (60 s)
    await expect(b.page.getByTestId('online-turn-indicator')).toHaveAttribute('data-turn', 'rival');
    await status(b.page, 'CHANNEL_ERROR'); // se cae Realtime: vuelve el sondeo de 300 ms
    await expect(b.page.getByTestId('online-turn-indicator')).toHaveAttribute('data-turn', 'mine', { timeout: 4000 });
    await ana.context.close();
    await b.context.close();
  });
});
