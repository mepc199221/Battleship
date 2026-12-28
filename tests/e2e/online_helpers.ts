import { expect, type Browser, type BrowserContext, type Page, type Route } from '@playwright/test';
import { api_error } from '../../src/online/http';
import { create_fixed_fleet, create_fixed_player_fleet } from '../../src/engine/fleet';
import { board_to_ships } from '../../src/online/rooms/fleet_codec';
import { type mock_rooms_server, type mock_user } from '../../src/online/rooms/mock_rooms_api';
import type { room_state } from '../../src/online/rooms/types';

/** Utilidades de las pruebas E2E online: dos contextos de navegador contra el servidor simulado del proceso de pruebas. */

export const users: Record<string, mock_user> = { ana: { id: 'ana', nickname: 'ana' }, beto: { id: 'beto', nickname: 'beto' }, carla: { id: 'carla', nickname: 'carla' } };
export const all_cells = 'ABCDEFGHIJ'.split('').flatMap((col) => Array.from({ length: 10 }, (_, i) => `${col}${i + 1}`));

export interface player {
  context: BrowserContext;
  page: Page;
  name: string;
}

async function attach_backend(context: BrowserContext, server: mock_rooms_server, latency_ms = 0): Promise<void> {
  await context.route('**/api/**', async (route) => {
    if (latency_ms) await new Promise((r) => setTimeout(r, latency_ms)); // viaje de ida y vuelta simulado
    try {
      await atender(route);
    } catch (error) {
      // Al cerrar el contexto puede quedar una petición simulada en vuelo (latencia): no es un fallo de la prueba.
      if (!/closed|disposed|Target page/i.test(String(error))) throw error;
    }
  });

  async function atender(route: Route): Promise<void> {
    const request = route.request();
    const token = (await request.headerValue('authorization'))?.replace('Bearer ', '') ?? '';
    const user = users[token];
    if (!user) return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: { code: 'unauthorized', message: 'Sesión caducada' } }) });
    const url = new URL(request.url());
    let body: unknown;
    try {
      body = request.postDataJSON();
    } catch {
      body = undefined;
    }
    try {
      const data = server.handle(user, request.method() as 'GET' | 'POST' | 'DELETE', url.pathname + url.search, body);
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
    } catch (e) {
      if (e instanceof api_error) return route.fulfill({ status: e.status, contentType: 'application/json', body: JSON.stringify({ error: { code: e.code, message: e.message } }) });
      return route.abort('internetdisconnected'); // sin red simulada
    }
  }
}

export async function open_player(browser: Browser, server: mock_rooms_server, name: string, options: { sala?: string; viewport?: { width: number; height: number }; latency_ms?: number; poll?: number; init_script?: string; query?: string } = {}): Promise<player> {
  const context = await browser.newContext({ locale: 'es-ES', reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'], viewport: options.viewport ?? { width: 1280, height: 900 } });
  await attach_backend(context, server, options.latency_ms);
  if (options.init_script) await context.addInitScript(options.init_script);
  const page = await context.newPage();
  await page.goto(`/online-dev.html?mode=http&user=${name}&poll=${options.poll ?? 300}&test_mode=true${options.sala ? `&sala=${options.sala}` : ''}${options.query ? `&${options.query}` : ''}`);
  return { context, page, name };
}

export const status = (p: player) => p.page.getByTestId('online-room');
export const peek = (server: mock_rooms_server, name: string, code: string) => server.handle(users[name], 'GET', `/api/rooms/state?code=${code}`) as room_state;

/** Prepara una batalla ya iniciada con las flotas fijas del motor y abre a los dos jugadores en la sala. */
export async function battle_ready(browser: Browser, server: mock_rooms_server) {
  const ana_fleet = board_to_ships(create_fixed_fleet());
  const beto_fleet = board_to_ships(create_fixed_player_fleet());
  const { code } = server.handle(users.ana, 'POST', '/api/rooms', {}) as { code: string };
  server.handle(users.beto, 'POST', '/api/rooms/join', { code });
  server.handle(users.ana, 'POST', '/api/rooms/ready', { code, ships: ana_fleet });
  server.handle(users.beto, 'POST', '/api/rooms/ready', { code, ships: beto_fleet });
  const ana = await open_player(browser, server, 'ana', { sala: code });
  const beto = await open_player(browser, server, 'beto', { sala: code });
  await expect(status(ana)).toHaveAttribute('data-status', 'battle');
  await expect(status(beto)).toHaveAttribute('data-status', 'battle');
  return { ana, beto, code, ana_fleet, beto_fleet };
}

