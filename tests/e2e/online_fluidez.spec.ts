import { expect, test } from '@playwright/test';
import { create_mock_rooms_server } from '../../src/online/rooms/mock_rooms_api';
import { battle_ready, open_player, peek, users } from './online_helpers';
import { test_mode_url } from './helpers';

/** Fluidez del modo online: disparo optimista, aviso de pausa/turno, sonido y botón Reportar del chat. */

/** AudioContext y vibración simulados: registran las frecuencias que suenan (660 = turno, 1320 = chat). */
const audio_spy = `
  window.__tones = []; window.__vibrations = 0;
  const param = () => ({ setValueAtTime: (f) => window.__tones.push(f), exponentialRampToValueAtTime() {} });
  window.AudioContext = class { constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; this.sampleRate = 8000; }
    resume() { return Promise.resolve(); }
    createOscillator() { return { type: '', frequency: param(), connect: (x) => x, start() {}, stop() {} }; }
    createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (x) => x }; } };
  navigator.vibrate = () => { window.__vibrations++; return true; };
`;
const tones = (page: import('@playwright/test').Page, freq: number) => page.evaluate((f) => (window as unknown as { __tones: number[] }).__tones.filter((x) => x === f).length, freq);

test.describe('Fluidez online', () => {
  test.setTimeout(60_000);

  test('disparo optimista: la casilla se marca al instante, se bloquea el doble disparo y se reconcilia', async ({ browser }) => {
    const server = create_mock_rooms_server({ first_turn: 'host' });
    const { ana, beto, code } = await battle_ready(browser, server);
    await ana.context.close();
    const slow = await open_player(browser, server, 'ana', { sala: code, latency_ms: 500 });
    const cell = slow.page.getByTestId('enemy-cell-A1');
    await expect(slow.page.getByTestId('online-turn-indicator')).toHaveAttribute('data-turn', 'mine');
    const t0 = Date.now();
    await cell.click();
    await expect(cell).toHaveAttribute('data-target', 'true', { timeout: 400 }); // «disparando…» antes de que responda el servidor
    const t_pending = Date.now() - t0;
    await expect(slow.page.getByTestId('online-shooting')).toContainText('A1');
    await expect(slow.page.getByTestId('enemy-cell-B1')).toBeDisabled(); // sin doble disparo mientras vuela el primero
    await expect(cell).not.toHaveAttribute('data-state', 'unknown');
    const t_marked = Date.now() - t0;
    test.info().annotations.push({ type: 'medida', description: `RTT 500 ms: pendiente ${t_pending} ms, marcada ${t_marked} ms` });
    expect(t_pending).toBeLessThan(400); // antes de la respuesta (500 ms); incluye el coste de Playwright
    expect(t_marked).toBeLessThan(1500); // cota holgada (el sondeo de expect añade retardo)
    await expect(cell).toHaveAttribute('data-target', 'false');
    expect(peek(server, 'ana', code).shots).toHaveLength(1);
    await slow.context.close();
    await beto.context.close();
  });

  test('si el disparo falla, se revierte la casilla y se muestra el error', async ({ browser }) => {
    const server = create_mock_rooms_server({ first_turn: 'host' });
    const { ana, beto, code } = await battle_ready(browser, server);
    await ana.page.route('**/api/rooms/shoot', async (route) => {
      await new Promise((r) => setTimeout(r, 300));
      await route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: { code: 'not_your_turn', message: 'No es su turno.' } }) });
    });
    const cell = ana.page.getByTestId('enemy-cell-C3');
    await cell.click();
    await expect(cell).toHaveAttribute('data-target', 'true');
    await expect(ana.page.getByTestId('room-action-error')).toContainText('No es su turno');
    await expect(cell).toHaveAttribute('data-target', 'false');
    await expect(cell).toHaveAttribute('data-state', 'unknown');
    expect(peek(server, 'ana', code).shots).toHaveLength(0);
    await ana.context.close();
    await beto.context.close();
  });

  test('aviso de pausa en el turno del rival y «¡Es su turno!» con sonido y vibración al recuperarlo', async ({ browser }) => {
    const server = create_mock_rooms_server({ first_turn: 'host' });
    const { ana, beto, code } = await battle_ready(browser, server);
    await beto.context.close();
    const b = await open_player(browser, server, 'beto', { sala: code, init_script: audio_spy });
    await expect(b.page.getByTestId('online-pause-banner')).toContainText('En pausa · turno de ana');
    await expect(b.page.getByTestId('online-pause-banner')).toContainText('le avisaremos');
    await expect(b.page.getByTestId('online-pause-countdown')).toBeVisible();
    await expect(b.page.getByTestId('online-turn-countdown')).toBeVisible();
    await expect(b.page.getByTestId('online-turn-banner')).toHaveAttribute('aria-live', 'polite');
    await expect(b.page.getByTestId('online-enemy-wrap')).toHaveAttribute('data-dimmed', 'true');
    await expect(b.page.getByTestId('enemy-cell-A1')).toBeDisabled();
    expect(await tones(b.page, 660)).toBe(0); // al abrir no suena

    await ana.page.getByTestId('enemy-cell-A1').click();
    await expect(b.page.getByTestId('online-your-turn-flash')).toHaveText('¡Es su turno! Dispare');
    await expect(b.page.getByTestId('online-pause-banner')).toHaveCount(0);
    await expect(b.page.getByTestId('enemy-cell-A2')).toBeEnabled();
    expect(await tones(b.page, 660)).toBeGreaterThan(0);
    expect(await b.page.evaluate(() => (window as unknown as { __vibrations: number }).__vibrations)).toBe(1);
    await expect(b.page.getByTestId('online-your-turn-flash')).toHaveCount(0, { timeout: 4000 });
    await ana.context.close();
    await b.context.close();
  });

  test('chat: suena solo con mensajes nuevos del rival, no con los propios, el historial ni los silenciados; cuenta no leídos', async ({ browser }) => {
    const server = create_mock_rooms_server({ first_turn: 'host' });
    const { ana, beto, code } = await battle_ready(browser, server);
    await beto.context.close();
    server.handle(users.ana, 'POST', '/api/rooms/chat', { code, body: 'mensaje antiguo' });
    const b = await open_player(browser, server, 'beto', { sala: code, init_script: audio_spy });
    await expect(b.page.getByTestId('chat-message-body').filter({ hasText: 'mensaje antiguo' })).toBeVisible();
    expect(await tones(b.page, 1320)).toBe(0); // historial inicial

    await b.page.getByTestId('chat-input').fill('mío');
    await b.page.getByTestId('chat-send').click();
    await expect(b.page.getByTestId('chat-message-body').filter({ hasText: 'mío' })).toBeVisible();
    expect(await tones(b.page, 1320)).toBe(0); // propio

    server.advance(1500);
    server.handle(users.ana, 'POST', '/api/rooms/chat', { code, body: 'hola rival' });
    await expect(b.page.getByTestId('chat-message-body').filter({ hasText: 'hola rival' })).toBeVisible();
    await expect.poll(() => tones(b.page, 1320)).toBe(1);

    await b.page.getByTestId('chat-collapse').click(); // plegado: cuenta no leídos
    server.advance(1500);
    server.handle(users.ana, 'POST', '/api/rooms/chat', { code, body: 'otro' });
    await expect(b.page.getByTestId('chat-unread')).toHaveAttribute('data-count', '1');
    await b.page.getByTestId('chat-collapse').click();
    await expect(b.page.getByTestId('chat-unread')).toHaveCount(0);

    await b.page.getByTestId('chat-mute-toggle').click(); // silenciado: ni sonido ni contador
    const before = await tones(b.page, 1320);
    server.advance(1500);
    server.handle(users.ana, 'POST', '/api/rooms/chat', { code, body: 'callado' });
    await b.page.waitForTimeout(1000);
    expect(await tones(b.page, 1320)).toBe(before);
    await ana.context.close();
    await b.context.close();
  });

  test('«Reportar» es pequeño, gris, sin subrayado, aparte del texto y los mensajes ajenos no pueden simularlo', async ({ browser }) => {
    const server = create_mock_rooms_server({ first_turn: 'host' });
    const { ana, beto, code } = await battle_ready(browser, server);
    server.handle(users.ana, 'POST', '/api/rooms/chat', { code, body: 'Reportar' });
    server.advance(1500);
    server.handle(users.ana, 'POST', '/api/rooms/chat', { code, body: '<button>Reportar</button>' });
    const msg = beto.page.getByTestId('chat-message').first();
    await expect(msg).toBeVisible();
    await msg.hover();
    const report = msg.locator('[data-testid^="chat-report-"]');
    await expect(report).toHaveAttribute('aria-label', 'Reportar mensaje');
    await expect(report).toContainText('⚑');
    const css = await report.evaluate((el) => {
      const s = getComputedStyle(el);
      return { size: parseFloat(s.fontSize), deco: s.textDecorationLine };
    });
    expect(css.size).toBeLessThanOrEqual(10);
    expect(css.deco).toBe('none');
    const box = (await report.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(28); // área táctil con padding, no con letra grande
    const body = msg.getByTestId('chat-message-body');
    expect(await body.locator('button').count()).toBe(0);
    expect(await beto.page.getByTestId('chat-message-body').locator('button').count()).toBe(0);
    expect(await beto.page.locator('[data-testid^="chat-report-"]').count()).toBe(2);
    await ana.context.close();
    await beto.context.close();
  });

  test('mide: clic → casilla marcada y disparo del rival → visto (RTT simulado 200 ms, sondeo de producción 2500 ms)', async ({ browser }) => {
    const server = create_mock_rooms_server({ first_turn: 'host' });
    const { ana, beto, code } = await battle_ready(browser, server);
    await ana.context.close();
    await beto.context.close();
    const a = await open_player(browser, server, 'ana', { sala: code, latency_ms: 200, poll: 2500 });
    const b = await open_player(browser, server, 'beto', { sala: code, latency_ms: 200, poll: 2500 });
    await expect(a.page.getByTestId('online-turn-indicator')).toHaveAttribute('data-turn', 'mine');
    await expect(b.page.getByTestId('online-turn-indicator')).toHaveAttribute('data-turn', 'rival');
    const t0 = Date.now();
    await a.page.getByTestId('enemy-cell-A1').click();
    await expect(a.page.getByTestId('enemy-cell-A1')).toHaveAttribute('data-target', 'true');
    const t_click_pending = Date.now() - t0;
    await expect(a.page.getByTestId('enemy-cell-A1')).not.toHaveAttribute('data-state', 'unknown');
    const t_click_marked = Date.now() - t0;
    await expect(b.page.getByTestId('ally-cell-A1')).not.toHaveAttribute('data-state', 'ship', { timeout: 6000 });
    const t_rival_sees = Date.now() - t0;
    console.log(`MEDIDA clic->pendiente ${t_click_pending} ms; clic->marcada ${t_click_marked} ms; clic->rival lo ve ${t_rival_sees} ms`);
    await a.context.close();
    await b.context.close();
  });

  test('la etiqueta «Control: Clic» ya no existe', async ({ page }) => {
    await page.goto(test_mode_url);
    await expect(page.getByTestId('control-mode')).toHaveCount(0);
  });
});
