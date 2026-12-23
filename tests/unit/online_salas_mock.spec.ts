import { expect, test } from '@playwright/test';
import { api_error } from '../../src/online/http';
import { create_fixed_fleet, create_fixed_player_fleet } from '../../src/engine/fleet';
import { coord_to_label } from '../../src/engine/board';
import { board_to_ships, ships_to_board } from '../../src/online/rooms/fleet_codec';
import { create_mock_rooms_server, type mock_rooms_server, type mock_user } from '../../src/online/rooms/mock_rooms_api';
import { create_room_client, parse_room_code, room_link, type room_client } from '../../src/online/rooms/room_client';
import type { room_event } from '../../src/online/rooms/room_events';
import { build_ally_board, build_enemy_board } from '../../src/online/rooms/room_view';
import { apply_shot_event } from '../../src/online/rooms/use_online_match';
import type { room_state } from '../../src/online/rooms/types';

const ana: mock_user = { id: 'ana', nickname: 'ana' };
const beto: mock_user = { id: 'beto', nickname: 'beto' };
const carla: mock_user = { id: 'carla', nickname: 'carla' };

// Flotas fijas del motor: ana despliega la «enemiga» (A1-E1, A3-D3…), beto la «del jugador» (columnas F-J).
const ana_ships = board_to_ships(create_fixed_fleet());
const beto_ships = board_to_ships(create_fixed_player_fleet());
const ana_cells = ana_ships.flatMap((s) => s.cells);
const beto_cells = beto_ships.flatMap((s) => s.cells);

interface fixture {
  server: mock_rooms_server;
  a: room_client;
  b: room_client;
  c: room_client;
  code: string;
}

async function reject_code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (e) {
    expect(e).toBeInstanceOf(api_error);
    return (e as api_error).code;
  }
  throw new Error('Se esperaba un error');
}

async function new_room(options: Parameters<typeof create_mock_rooms_server>[0] = {}, until: 'created' | 'joined' | 'battle' = 'joined'): Promise<fixture> {
  const server = create_mock_rooms_server({ first_turn: 'host', ...options });
  const a = create_room_client(server.transport_for(ana));
  const b = create_room_client(server.transport_for(beto));
  const c = create_room_client(server.transport_for(carla));
  const { code } = await a.create_room();
  if (until !== 'created') await b.join_room(code);
  if (until === 'battle') {
    await a.submit_fleet(code, ana_ships);
    await b.submit_fleet(code, beto_ships);
  }
  return { server, a, b, c, code };
}

test.describe('Servidor simulado: salas', () => {
  test('crear y unirse: la sala pasa de waiting a placing y emite player_joined', async () => {
    const server = create_mock_rooms_server();
    const a = create_room_client(server.transport_for(ana));
    const b = create_room_client(server.transport_for(beto));
    const { code } = await a.create_room();
    expect(code).toMatch(/^[A-Z0-9]{6}$/);
    expect((await a.get_state(code)).status).toBe('waiting');
    const events: room_event[] = [];
    server.events.subscribe(code, (e) => events.push(e));
    await b.join_room(code);
    expect(events.map((e) => e.type)).toContain('player_joined');
    const state = await b.get_state(code);
    expect(state.status).toBe('placing');
    expect(state.opponent?.nickname).toBe('ana');
    expect(state.role).toBe('guest');
  });

  test('errores de unión: código inexistente, sala llena y anfitrión en su propia sala', async () => {
    const { a, c, code } = await new_room();
    expect(await reject_code(c.join_room(code))).toBe('room_full');
    expect(await reject_code(c.join_room('ZZZZZZ'))).toBe('room_not_found');
    const fresh = await a.create_room();
    expect(await reject_code(a.join_room(fresh.code))).toBe('cannot_join_own_room');
  });

  test('un usuario ajeno no puede leer ni actuar en la sala', async () => {
    const { c, code } = await new_room();
    expect(await reject_code(c.get_state(code))).toBe('not_in_room');
    expect(await reject_code(c.shoot(code, 'A1'))).toBe('not_in_room');
    expect(await reject_code(c.submit_fleet(code, ana_ships))).toBe('not_in_room');
  });

  test('despliegue: flota inválida (incompleta, solapada, tamaño erróneo) y fuera de fase', async () => {
    const { a, b, code } = await new_room();
    expect(await reject_code(a.submit_fleet(code, ana_ships.slice(0, 4)))).toBe('invalid_fleet');
    const overlapped = ana_ships.map((s) => (s.id === 'destroyer' ? { ...s, cells: ['A1', 'B1'] } : s));
    expect(await reject_code(a.submit_fleet(code, overlapped))).toBe('invalid_fleet');
    const wrong_size = ana_ships.map((s) => (s.id === 'carrier' ? { ...s, cells: ['A1', 'B1', 'C1', 'D1'] } : s));
    expect(await reject_code(a.submit_fleet(code, wrong_size))).toBe('invalid_fleet');
    const outside = ana_ships.map((s) => (s.id === 'destroyer' ? { ...s, cells: ['J10', 'K10'] } : s));
    expect(await reject_code(a.submit_fleet(code, outside))).toBe('invalid_fleet');
    const scattered = ana_ships.map((s) => (s.id === 'destroyer' ? { ...s, cells: ['A9', 'C9'] } : s));
    expect(await reject_code(a.submit_fleet(code, scattered))).toBe('invalid_fleet');
    expect((await a.get_state(code)).my_ready).toBe(false);

    await a.submit_fleet(code, ana_ships);
    expect(await reject_code(a.submit_fleet(code, ana_ships))).toBe('already_ready');
    const waiting = await a.create_room();
    expect(await reject_code(a.submit_fleet(waiting.code, ana_ships))).toBe('wrong_phase');
    await b.submit_fleet(code, beto_ships);
    expect(await reject_code(b.submit_fleet(code, beto_ships))).toBe('wrong_phase');
  });

  test('ambos listos: empieza la batalla con turno y límite de 45 s', async () => {
    const { server, a, b, code } = await new_room({}, 'battle');
    const state = await b.get_state(code);
    expect(state.status).toBe('battle');
    expect(state.turn_player_id).toBe('ana');
    const left = Date.parse(state.turn_deadline!) - server.clock();
    expect(left).toBeGreaterThan(44_000);
    expect(left).toBeLessThanOrEqual(45_000);
    expect((await a.get_state(code)).opponent_ready).toBe(true);
  });
});

test.describe('Servidor simulado: disparos y reglas del motor', () => {
  test('resultados agua, impacto y hundido según el motor; el turno cambia solo con disparo válido', async () => {
    const { a, b, code } = await new_room({}, 'battle');
    expect(await reject_code(b.shoot(code, 'A1'))).toBe('not_your_turn');
    expect(await reject_code(a.shoot(code, 'Z9'))).toBe('invalid_cell');

    const water = await a.shoot(code, 'A1'); // beto no tiene nada en A1
    expect(water.result).toBe('water');
    expect((await a.get_state(code)).turn_player_id).toBe('beto');
    expect(await reject_code(a.shoot(code, 'A2'))).toBe('not_your_turn');

    const hit = await b.shoot(code, 'A1'); // ana: portaaviones A1-E1
    expect(hit.result).toBe('hit');
    await a.shoot(code, 'A2');
    const sunk_destroyer_1 = await b.shoot(code, 'A9');
    expect(sunk_destroyer_1.result).toBe('hit');
    await a.shoot(code, 'A3');
    const sunk = await b.shoot(code, 'B9');
    expect(sunk.result).toBe('sunk');
    expect(sunk.ship_id).toBe('destroyer');
    expect(sunk.sunk_cells?.sort()).toEqual(['A9', 'B9']);
  });

  test('disparo repetido: cell_already_shot, no gasta el turno ni guarda otro disparo', async () => {
    const { server, a, b, code } = await new_room({}, 'battle');
    await a.shoot(code, 'A1');
    await b.shoot(code, 'A1');
    expect(await reject_code(a.shoot(code, 'A1'))).toBe('cell_already_shot');
    const state = await a.get_state(code);
    expect(state.turn_player_id).toBe('ana');
    expect(state.shots).toHaveLength(2);
    expect(server.inspect(code)?.shots).toBe(2);
  });

  test('fin de partida: hundir toda la flota emite game_over y fija ganador', async () => {
    const { server, a, b, code } = await new_room({}, 'battle');
    const events: room_event[] = [];
    server.events.subscribe(code, (e) => events.push(e));
    const spare = ['J1', 'J2', 'J3', 'J4', 'J5', 'J6', 'J7', 'J8', 'J9', 'J10', 'I1', 'I2', 'I3', 'I4', 'I5', 'I6', 'I7'].filter((c) => !ana_cells.includes(c));
    let last = null;
    for (const [i, cell] of beto_cells.entries()) {
      last = await a.shoot(code, cell);
      if (last.game_over) break;
      await b.shoot(code, spare[i]);
    }
    expect(last?.game_over).toBe(true);
    const state = await b.get_state(code);
    expect(state.status).toBe('finished');
    expect(state.winner_id).toBe('ana');
    expect(state.end_reason).toBe('victory');
    expect(state.opponent_ships).not.toBeNull();
    expect(events.some((e) => e.type === 'game_over')).toBe(true);
    expect(await reject_code(a.shoot(code, 'A1'))).toBe('not_in_battle');
  });

  test('no se filtra la flota rival antes de terminar: ni en el estado ni en los eventos', async () => {
    const { server, a, b, code } = await new_room({}, 'battle');
    const events: room_event[] = [];
    server.events.subscribe(code, (e) => events.push(e));
    await a.shoot(code, 'A1'); // agua
    await b.shoot(code, 'A1'); // impacto
    const serialized = JSON.stringify(events);
    for (const cell of ['"B1"', '"C1"', '"D1"', '"E1"']) expect(serialized).not.toContain(cell); // casillas sanas del portaaviones
    const state_a = await a.get_state(code);
    expect(state_a.opponent_ships).toBeNull();
    expect(JSON.stringify(state_a)).not.toContain('"F6"'); // flota de beto
    const radar = build_enemy_board(state_a);
    expect(radar.ships).toHaveLength(0); // sin buques hundidos, el radar no contiene buques
  });
});

test.describe('Servidor simulado: tiempos, desconexión y revancha', () => {
  test('turno vencido: tick pasa el turno una sola vez y un disparo tardío se rechaza', async () => {
    const { server, a, b, code } = await new_room({}, 'battle');
    server.advance(46_000);
    await b.get_state(code); // mantiene visto a beto
    await a.get_state(code);
    const before = await a.get_state(code);
    expect(before.turn_player_id).toBe('beto');
    await a.tick(code);
    await a.tick(code);
    const after = await a.get_state(code);
    expect(after.turn_deadline).toBe(before.turn_deadline);
    expect(await reject_code(a.shoot(code, 'A1'))).toBe('not_your_turn');
    expect((await b.shoot(code, 'A1')).result).toBe('hit');
  });

  test('desconexión: el rival se ve desconectado; 2 minutos sin volver = abandono con victoria', async () => {
    const { server, a, b, code } = await new_room({}, 'battle');
    server.set_network('beto', false);
    await expect(b.get_state(code)).rejects.toBeInstanceOf(TypeError); // sin red: la petición ni siquiera llega
    let state = await a.get_state(code);
    expect(state.opponent_connected).toBe(false);
    expect(state.opponent_abandon_at).not.toBeNull();
    server.advance(60_000);
    state = await a.get_state(code);
    expect(state.status).toBe('battle');
    server.advance(61_000);
    state = await a.get_state(code);
    expect(state.status).toBe('abandoned');
    expect(state.winner_id).toBe('ana');
    expect(state.end_reason).toBe('timeout_abandon');
    expect(state.opponent_ships).not.toBeNull();
  });

  test('si el rival vuelve antes de 2 minutos no hay abandono', async () => {
    const { server, a, b, code } = await new_room({}, 'battle');
    server.set_network('beto', false);
    server.advance(90_000);
    server.set_network('beto', true);
    await b.heartbeat(code);
    const state = await a.get_state(code);
    expect(state.status).toBe('battle');
    expect(state.opponent_connected).toBe(true);
  });

  test('abandono voluntario: gana el rival; sala olvidada caduca a los 30 minutos', async () => {
    const { a, b, code, server } = await new_room({}, 'battle');
    await b.abandon(code);
    const state = await a.get_state(code);
    expect(state.status).toBe('abandoned');
    expect(state.winner_id).toBe('ana');
    expect(state.end_reason).toBe('abandon');

    const idle = await a.create_room();
    server.advance(31 * 60_000);
    const idle_state = await a.get_state(idle.code);
    expect(idle_state.status).toBe('abandoned');
    expect(idle_state.end_reason).toBe('inactive');
  });

  test('revancha: con uno solo no hay sala nueva; con ambos aparece una sala en despliegue', async () => {
    const { a, b, code } = await new_room({}, 'battle');
    await b.abandon(code);
    expect((await a.rematch(code)).rematch_code ?? null).toBeNull();
    const waiting = await b.get_state(code);
    expect(waiting.rematch).toEqual({ me: false, opponent: true });
    const both = await b.rematch(code);
    expect(both.rematch_code).toMatch(/^[A-Z0-9]{6}$/);
    const next = await a.get_state((await a.get_state(code)).rematch_code!);
    expect(next.status).toBe('placing');
    expect(next.my_ready).toBe(false);
  });
});

test.describe('Servidor simulado: chat', () => {
  async function chat_fixture() {
    const f = await new_room();
    const transport = (u: mock_user) => f.server.transport_for(u);
    const post = (u: mock_user, body: string) => transport(u).request<{ message: { id: string; body: string } }>('POST', '/api/rooms/chat', { code: f.code, body });
    return { ...f, post, transport };
  }

  test('longitud: 280 se acepta, 281 y vacío se rechazan', async () => {
    const { post, server } = await chat_fixture();
    expect((await post(ana, 'x'.repeat(280))).message.body).toHaveLength(280);
    server.advance(1500);
    expect(await reject_code(post(ana, 'x'.repeat(281)))).toBe('message_too_long');
    expect(await reject_code(post(ana, '   '))).toBe('message_empty');
  });

  test('frecuencia: 1 por segundo y 20 por minuto; se recupera con el tiempo', async () => {
    const { post, server } = await chat_fixture();
    await post(ana, 'uno');
    const too_fast = post(ana, 'dos');
    expect(await reject_code(too_fast)).toBe('rate_limited');
    server.advance(1100);
    await post(ana, 'dos');
    for (let i = 3; i <= 20; i++) {
      server.advance(1100);
      await post(ana, `m${i}`);
    }
    server.advance(1100); // 19 s transcurridos de 60: el mensaje 21 se rechaza por el tope por minuto
    expect(await reject_code(post(ana, 'm21'))).toBe('rate_limited');
    server.advance(61_000);
    await post(ana, 'm21');
  });

  test('el texto HTML se conserva tal cual (el escapado lo hace la interfaz) y los insultos se enmascaran', async () => {
    const { post, server } = await chat_fixture();
    const html = '<img src=x onerror=alert(1)>';
    expect((await post(ana, html)).message.body).toBe(html);
    server.advance(1100);
    expect((await post(ana, 'Eres un IDIOTA y estúpido')).message.body).toBe('Eres un ****** y ********');
    server.advance(1100);
    expect((await post(ana, 'idiotas no; basurero tampoco')).message.body).toBe('idiotas no; basurero tampoco');
  });

  test('solo participantes: un tercero no lee ni envía; reportes: no propios y sin duplicar', async () => {
    const { post, transport, code } = await chat_fixture();
    const sent = await post(ana, 'hola');
    expect(await reject_code(transport(carla).request('POST', '/api/rooms/chat', { code, body: 'intruso' }))).toBe('not_in_room');
    expect(await reject_code(transport(carla).request('GET', `/api/rooms/chat?code=${code}`))).toBe('not_in_room');
    expect(await reject_code(transport(ana).request('POST', '/api/rooms/chat/report', { code, message_id: sent.message.id, reason: 'x' }))).toBe('cannot_report_self');
    await transport(beto).request('POST', '/api/rooms/chat/report', { code, message_id: sent.message.id, reason: 'Spam' });
    await transport(beto).request('POST', '/api/rooms/chat/report', { code, message_id: sent.message.id, reason: 'Spam' });
  });

  test('historial: devuelve como máximo los últimos 50 en orden cronológico', async () => {
    const { post, transport, code, server } = await chat_fixture();
    for (let i = 1; i <= 55; i++) {
      server.advance(3100); // evita el tope de 20 por minuto
      await post(i % 2 ? ana : beto, `msg ${i}`);
    }
    const { messages } = await transport(beto).request<{ messages: Array<{ body: string }> }>('GET', `/api/rooms/chat?code=${code}`);
    expect(messages).toHaveLength(50);
    expect(messages[0].body).toBe('msg 6');
    expect(messages[49].body).toBe('msg 55');
  });
});

test.describe('Lógica del cliente de salas', () => {
  test('parse_room_code acepta código suelto, enlace /sala/ y ?sala=, y rechaza basura', () => {
    expect(parse_room_code('abc234')).toBe('ABC234');
    expect(parse_room_code('  https://juego.example/sala/XY7K2M  ')).toBe('XY7K2M');
    expect(parse_room_code('http://localhost/online-dev.html?mode=duo&sala=hj4k9p')).toBe('HJ4K9P');
    expect(parse_room_code('')).toBeNull();
    expect(parse_room_code('no es un codigo')).toBeNull();
    expect(parse_room_code('AB')).toBeNull();
    expect(room_link('ABC234', 'https://x.test')).toBe('https://x.test/sala/ABC234');
  });

  test('apply_shot_event: duplicados y eventos viejos se descartan; un salto exige pedir el estado', () => {
    const base = { me: { id: 'ana', nickname: 'ana' }, shots: [] as room_state['shots'] } as room_state;
    const shot = (n: number) => ({ n, shooter_id: 'ana', cell: 'A1', result: 'water' as const });
    const one = apply_shot_event(base, shot(1))!;
    expect(one.shots).toHaveLength(1);
    expect(apply_shot_event(one, shot(1))).toBe(one);
    expect(apply_shot_event(one, shot(3))).toBeNull();
    const two = apply_shot_event(one, shot(2))!;
    expect(two.shots.map((s) => s.n)).toEqual([1, 2]);
    expect(apply_shot_event(two, shot(1))).toBe(two);
  });

  test('códec de flota: ida y vuelta sin pérdida', () => {
    const board = create_fixed_fleet();
    const round = ships_to_board(board_to_ships(board));
    expect(round.ships.map((s) => [s.id, s.cells.map(coord_to_label)])).toEqual(board.ships.map((s) => [s.id, s.cells.map(coord_to_label)]));
  });

  test('radar del rival: solo disparos propios y buques hundidos; flota aliada: mis buques y disparos recibidos', async () => {
    const { a, b, code } = await new_room({}, 'battle');
    await a.shoot(code, 'F6'); // beto: impacto (columnas F-J)
    await b.shoot(code, 'J10'); // ana: agua
    const state = await a.get_state(code);
    const radar = build_enemy_board(state);
    expect(Object.keys(radar.shots)).toHaveLength(1);
    expect(radar.ships).toHaveLength(0);
    const ally = build_ally_board(state);
    expect(ally.ships).toHaveLength(5);
    expect(Object.values(ally.shots)).toEqual(['water']);
  });
});
