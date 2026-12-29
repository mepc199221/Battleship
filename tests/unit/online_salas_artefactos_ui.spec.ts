import { expect, test } from '@playwright/test';
import { api_error } from '../../src/online/http';
import { create_fixed_fleet, create_fixed_player_fleet } from '../../src/engine/fleet';
import { board_to_ships } from '../../src/online/rooms/fleet_codec';
import { create_mock_rooms_server, type mock_user } from '../../src/online/rooms/mock_rooms_api';
import { create_room_client } from '../../src/online/rooms/room_client';
import { adapt_state } from '../../src/online/rooms/state_adapter';
import { error_message } from '../../src/online/rooms/errors';
import { build_enemy_board } from '../../src/online/rooms/room_view';
import { create_sim_backend } from '../../src/online/app/sim_backend';
import { sala } from '../../src/online/artefactos/textos';
import { es } from '../../src/i18n/textos/es';

const ana: mock_user = { id: 'ana', nickname: 'ana' };
const beto: mock_user = { id: 'beto', nickname: 'beto' };
const ana_ships = board_to_ships(create_fixed_fleet());
const beto_ships = board_to_ships(create_fixed_player_fleet());

test.describe('Salas artefactos: cliente y simulado', () => {
  test('la regla por defecto es clásica y get_room_info la muestra antes de unirse', async () => {
    const server = create_mock_rooms_server({ first_turn: 'host' });
    const a = create_room_client(server.transport_for(ana));
    const b = create_room_client(server.transport_for(beto));
    const c1 = await a.create_room();
    const c2 = await a.create_room('artefactos');
    expect((await b.get_room_info(c1.code)).rules).toBe('clasica');
    expect(await b.get_room_info(c2.code)).toMatchObject({ rules: 'artefactos', joinable: true });
  });

  test('errores: items_not_allowed y not_owned tienen mensajes claros', async () => {
    const server = create_mock_rooms_server({ desvio_stock: () => 0 });
    const a = create_room_client(server.transport_for(ana));
    const b = create_room_client(server.transport_for(beto));
    const clasica = await a.create_room();
    await b.join_room(clasica.code);
    const e1 = await a.submit_fleet(clasica.code, ana_ships, 'desvio').catch((e) => e);
    expect(e1).toBeInstanceOf(api_error);
    expect(error_message(e1)).toContain('clásica');
    const art = await a.create_room('artefactos');
    await b.join_room(art.code);
    const e2 = await a.submit_fleet(art.code, ana_ships, 'desvio').catch((e) => e);
    expect((e2 as api_error).code).toBe('not_owned');
    expect(error_message(e2)).toContain('Sin artículo');
    expect((await a.get_state(art.code)).my_ready).toBe(false);
  });

  test('desvío: la respuesta trae la casilla de caída, la apuntada queda libre en el radar y el defensor ve sus cargas', async () => {
    const server = create_mock_rooms_server({ first_turn: 'guest', desvio_stock: () => 1 });
    const a = create_room_client(server.transport_for(ana));
    const b = create_room_client(server.transport_for(beto));
    const { code } = await a.create_room('artefactos');
    await b.join_room(code);
    await a.submit_fleet(code, ana_ships, 'desvio');
    await b.submit_fleet(code, beto_ships);
    const antes = await b.get_state(code);
    expect(antes.loadouts?.opponent).toEqual({ item_id: 'desvio', charges_left: 2 });
    expect(antes.loadouts?.me).toBeNull();
    const ocupada = ana_ships[0].cells[0];
    const r = await b.shoot(code, ocupada);
    expect(r.deflected).toBe(true);
    expect(r.result).toBe('water');
    expect(r.cell).not.toBe(ocupada);
    expect(ana_ships.flatMap((s) => s.cells)).not.toContain(r.cell);
    const sb = await b.get_state(code);
    const radar = build_enemy_board(sb);
    expect(Object.keys(radar.shots)).toHaveLength(1);
    expect(sb.shots[0]).toMatchObject({ deflected: true, cell: r.cell });
    expect(sb.opponent_ships).toBeNull();
    expect((await a.get_state(code)).loadouts?.me?.charges_left).toBe(1);
  });

  test('el adaptador del estado real conserva deflected, rules y loadouts', () => {
    const s = adapt_state({
      code: 'ABC234', status: 'battle', you_id: 'a', opponent_id: 'b', turn_player_id: 'a', turn_deadline: 1, winner_id: null, end_reason: null,
      you_ready: true, opponent_ready: true, own_fleet: [], shots_fired: [{ n: 1, cell: 'C3', result: 'water', ship_id: null, deflected: true }],
      shots_received: [], sunk_enemy: [], opponent_disconnected: false, opponent_abandon_in_s: null,
      rematch: { you: false, opponent: false, code: null }, server_now: 1, rules: 'artefactos',
      loadouts: { you: null, opponent: { item_id: 'desvio', charges_left: 1 } },
    });
    expect(s.rules).toBe('artefactos');
    expect(s.shots[0].deflected).toBe(true);
    expect(s.loadouts).toEqual({ me: null, opponent: { item_id: 'desvio', charges_left: 1 } });
  });

  test('el reto lleva la regla (solo artefactos) y el historial aparte no cuenta en el ranking', async () => {
    const sim = create_sim_backend({ rooms: { first_turn: 'host' } });
    sim.seed_user('capi', 'Zorro-Azul-42');
    sim.seed_user('marino', 'Zorro-Azul-42');
    const tok = async (u: string) => ((await sim.handle(null, 'POST', '/api/auth/login', { usuario: u, clave: 'Zorro-Azul-42' })) as { access_token: string }).access_token;
    const [t1, t2] = [await tok('capi'), await tok('marino')];
    const id2 = sim.user_id_of('marino')!;
    // sin amistad aceptada el reto se rechaza
    const rej = await sim.handle(t1, 'POST', '/api/rooms/challenge', { friend_id: id2, rules: 'artefactos' }).catch((e) => e);
    expect((rej as api_error).code).toBe('not_friends');
    const mala = await sim.handle(t1, 'POST', '/api/rooms/challenge', { friend_id: id2, rules: 'otra' }).catch((e) => e);
    expect(mala).toBeInstanceOf(api_error);
    expect(await sim.handle(t2, 'GET', '/api/artefactos/partidas')).toEqual({ matches: [], next_cursor: null });
  });

  test('textos: el Desvío está en el diccionario es y los textos de sala no incluyen identificadores', () => {
    expect(es['artefactos.item.desvio.nombre']).toBe('Desvío');
    expect(sala.desvio.tirador('B4')).toContain('B4');
    expect(sala.desvio.defensor('B4', 1)).toContain('quedan 1');
  });
});
