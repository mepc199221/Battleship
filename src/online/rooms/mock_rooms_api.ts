/**
 * Servidor simulado en memoria del modo online (salas, partida y chat).
 * Aplica las reglas reales con `src/engine/` (flota válida, disparo repetido, fin de partida) y los
 * turnos, tiempos y abandonos de `openspec/changes/online-salas-partida`. Permite desarrollar y probar
 * la interfaz sin Supabase ni funciones serverless. No es seguridad: no sustituye al backend.
 */
import { api_error, type http_method, type http_transport } from '../http';
import type { board } from '../../engine/types';
import { coord_to_label, fire_at, is_fleet_sunk, label_to_coord, can_place_ship, place_ship, create_empty_board } from '../../engine/board';
import { fleet_specs } from '../../engine/fleet';
import { create_event_bus, type room_events_source, type room_event } from './room_events';
import type { end_reason, fleet_payload_ship, room_loadout, room_rules, room_state, room_shot, room_status, shoot_response } from './types';
import { cargas_desvio, resolver_desvio } from '../../engine/artefactos/desvio';
import { create_rng } from '../../engine/rng';
import type { chat_message } from '../chat/types';
import { chat_max_length } from '../chat/types';

export interface mock_user {
  id: string;
  nickname: string;
}

export interface mock_options {
  /** Reloj base (por defecto `Date.now`); `advance()` suma un desfase sobre él. */
  now?: () => number;
  turn_ms?: number;
  /** Sin latidos durante este tiempo el rival se muestra desconectado. */
  stale_ms?: number;
  /** Sin latidos durante este tiempo la partida se abandona. */
  abandon_ms?: number;
  inactive_ms?: number;
  /** Quién abre la batalla: sorteo (por defecto) o fijo para pruebas deterministas. */
  first_turn?: 'host' | 'guest' | 'random';
  random?: () => number;
  /** Fase 3: existencias de Desvío por usuario (por defecto 1 cada uno). Se descuentan al declararlo, como el servidor real. */
  desvio_stock?: (user_id: string) => number;
  /** Fase 3: inventario externo (lo usa el simulado completo para compartirlo con la tienda simulada). Sustituye a `desvio_stock`. */
  inventory?: { qty(user_id: string): number; consume(user_id: string): void };
}

interface chat_record extends chat_message {
  room_code: string;
}

interface room_record {
  code: string;
  host: mock_user;
  guest: mock_user | null;
  status: room_status;
  fleets: Map<string, { ships: fleet_payload_ship[]; board: board }>;
  turn_player_id: string | null;
  turn_deadline: number | null;
  shots: room_shot[];
  winner_id: string | null;
  end_reason: end_reason | null;
  seen: Map<string, number>;
  last_activity: number;
  rematch: Set<string>;
  rematch_code: string | null;
  messages: chat_record[];
  chat_log: Map<string, number[]>;
  reports: Set<string>;
  rules: room_rules;
  loadouts: Map<string, room_loadout>;
}

export interface mock_rooms_server {
  /** Transporte HTTP con la identidad de `user` (úsese con `set_transport` o `create_room_client`). */
  transport_for(user: mock_user): http_transport;
  /** Atiende una petición; lanza `api_error` con los códigos estables del contrato. */
  handle(user: mock_user, method: http_method, path: string, body?: unknown): unknown;
  events: room_events_source;
  /** Simula pérdida o recuperación de red de un jugador: sin red sus peticiones fallan y el rival lo ve desconectado. */
  set_network(user_id: string, online: boolean): void;
  /** Adelanta el reloj del servidor (turno vencido, abandono…). */
  advance(ms: number): void;
  clock(): number;
  /** Solo pruebas: inspección del registro interno. */
  inspect(code: string): { status: room_status; turn_player_id: string | null; shots: number; messages: number } | null;
}

const code_alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const insults = ['idiota', 'imbecil', 'estupido', 'basura'];
const history_limit = 50;

function fail(status: number, code: string, message: string, retry_after_s?: number): never {
  throw new api_error(code, message, status, retry_after_s);
}

function strip_accents(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/** Enmascara insultos de la lista (palabra completa, sin distinguir mayúsculas ni acentos). */
function mask_insults(body: string): string {
  return body.replace(/[\p{L}\p{N}_]+/gu, (word) => (insults.includes(strip_accents(word).toLowerCase()) ? '*'.repeat(word.length) : word));
}

function validate_fleet(ships: unknown): { board: board; ships: fleet_payload_ship[] } | null {
  if (!Array.isArray(ships) || ships.length !== fleet_specs.length) return null;
  let b = create_empty_board();
  const clean: fleet_payload_ship[] = [];
  for (const raw of ships as Array<Partial<fleet_payload_ship>>) {
    const spec = fleet_specs.find((f) => f.id === raw?.id);
    if (!spec || !Array.isArray(raw.cells) || raw.cells.length !== spec.length || raw.cells.some((c) => typeof c !== 'string')) return null;
    const cells = raw.cells.map((c) => label_to_coord(c));
    if (cells.some((c) => c === null)) return null;
    const coords = cells as NonNullable<(typeof cells)[number]>[];
    const sorted = [...coords].sort((a, b2) => a.row - b2.row || a.col - b2.col);
    const first = sorted[0];
    const horizontal = sorted.every((c) => c.row === first.row);
    const vertical = sorted.every((c) => c.col === first.col);
    if (!horizontal && !vertical) return null;
    const direction = horizontal ? 'horizontal' : 'vertical';
    if (!can_place_ship(b, spec, first, direction)) return null;
    const placed = place_ship(b, spec, first, direction);
    if (!placed) return null;
    // Las casillas deben ser exactamente las del buque (contiguas, sin repetir).
    const expected = new Set(placed.ships[placed.ships.length - 1].cells.map(coord_to_label));
    if (!raw.cells.every((c) => expected.has(c)) || new Set(raw.cells).size !== spec.length) return null;
    b = placed;
    clean.push({ id: spec.id, cells: [...raw.cells] });
  }
  return { board: b, ships: clean };
}

export function create_mock_rooms_server(options: mock_options = {}): mock_rooms_server {
  const turn_ms = options.turn_ms ?? 45_000;
  const stale_ms = options.stale_ms ?? 50_000;
  const abandon_ms = options.abandon_ms ?? 120_000;
  const inactive_ms = options.inactive_ms ?? 30 * 60_000;
  const random = options.random ?? Math.random;
  const base_now = options.now ?? Date.now;
  let offset = 0;
  const now = () => base_now() + offset;

  const rooms = new Map<string, room_record>();
  const offline = new Set<string>();
  const bus = create_event_bus();
  let message_seq = 0;

  const emit = (event: room_event) => bus.emit(event);
  const iso = (ms: number) => new Date(ms).toISOString();

  function new_code(): string {
    for (;;) {
      const code = Array.from({ length: 6 }, () => code_alphabet[Math.floor(random() * code_alphabet.length)]).join('');
      if (!rooms.has(code)) return code;
    }
  }

  const stock = new Map<string, number>();
  const stock_of = (id: string) => (options.inventory ? options.inventory.qty(id) : (stock.get(id) ?? options.desvio_stock?.(id) ?? 1));
  const consume_desvio = (id: string) => {
    if (options.inventory) options.inventory.consume(id);
    else stock.set(id, stock_of(id) - 1);
  };

  /** Historial aparte de salas `artefactos` terminadas (`GET /api/artefactos/partidas`), solo con lo que ve cada jugador. */
  function artifact_matches(user: mock_user, cursor: string | null) {
    const mine = [...rooms.values()].filter((r) => r.rules === 'artefactos' && r.status === 'finished' && r.winner_id && is_member(r, user));
    const rows = mine.map((r) => {
      const opponent = other_of(r, user.id)!;
      const count = (id: string, only_hits: boolean) => r.shots.filter((x) => x.shooter_id === id && (!only_hits || x.result !== 'water')).length;
      return { room_id: r.code, won: r.winner_id === user.id, finished_at: r.last_activity, shots: count(user.id, false), hits: count(user.id, true), opponent_shots: count(opponent.id, false), opponent_hits: count(opponent.id, true), opponent_nickname: opponent.nickname };
    });
    rows.sort((a, b) => b.finished_at - a.finished_at);
    const start = cursor ? Number(cursor) : 0;
    if (!Number.isInteger(start) || start < 0) fail(400, 'invalid_request', 'La petición no es válida.');
    return { matches: rows.slice(start, start + 20), next_cursor: start + 20 < rows.length ? String(start + 20) : null };
  }

  function create_record(host: mock_user, guest: mock_user | null, rules: room_rules = 'clasica'): room_record {
    const t = now();
    const room: room_record = {
      code: new_code(),
      host,
      guest,
      status: guest ? 'placing' : 'waiting',
      fleets: new Map(),
      turn_player_id: null,
      turn_deadline: null,
      shots: [],
      winner_id: null,
      end_reason: null,
      seen: new Map([[host.id, t]]),
      last_activity: t,
      rematch: new Set(),
      rematch_code: null,
      messages: [],
      chat_log: new Map(),
      reports: new Set(),
      rules,
      loadouts: new Map(),
    };
    if (guest) room.seen.set(guest.id, t);
    rooms.set(room.code, room);
    return room;
  }

  function get_room(code: unknown): room_record {
    const key = typeof code === 'string' ? code.trim().toUpperCase() : '';
    const room = rooms.get(key);
    if (!room) fail(404, 'room_not_found', 'No existe ninguna sala con ese código.');
    return room;
  }

  const participants = (room: room_record) => [room.host, room.guest].filter((p): p is mock_user => p !== null);
  const is_member = (room: room_record, user: mock_user) => participants(room).some((p) => p.id === user.id);
  function other_of(room: room_record, user_id: string): mock_user | null {
    return room.host.id === user_id ? room.guest : room.host;
  }
  function require_member(room: room_record, user: mock_user): void {
    if (!is_member(room, user)) fail(403, 'not_in_room', 'No participa en esta sala.');
  }

  function finish(room: room_record, status: 'finished' | 'abandoned', winner_id: string | null, reason: end_reason): void {
    room.status = status;
    room.winner_id = winner_id;
    room.end_reason = reason;
    room.turn_deadline = null;
    emit({ type: 'game_over', code: room.code, winner_id, end_reason: reason });
  }

  /** Evaluación perezosa de tiempos (equivale a `expire_rooms()` + comprobaciones de cada petición). Idempotente. */
  function sweep(room: room_record): void {
    const t = now();
    if (room.status === 'waiting' || room.status === 'placing' || room.status === 'battle') {
      if ((room.status === 'waiting' || room.status === 'placing') && t - room.last_activity > inactive_ms) {
        finish(room, 'abandoned', null, 'inactive');
        return;
      }
      if (room.guest) {
        const stale = participants(room).filter((p) => t - (room.seen.get(p.id) ?? 0) > abandon_ms);
        if (stale.length === 1) {
          finish(room, 'abandoned', other_of(room, stale[0].id)!.id, 'timeout_abandon');
          return;
        }
        if (stale.length === 2) {
          finish(room, 'abandoned', null, 'timeout_abandon');
          return;
        }
      }
    }
    if (room.status === 'battle' && room.turn_deadline !== null && t > room.turn_deadline && room.turn_player_id) {
      const next = other_of(room, room.turn_player_id)!;
      room.turn_player_id = next.id;
      room.turn_deadline = t + turn_ms;
      emit({ type: 'turn_changed', code: room.code, turn_player_id: next.id, turn_deadline: iso(room.turn_deadline), reason: 'timeout' });
    }
  }

  function connected(room: room_record, user_id: string): boolean {
    return !offline.has(user_id) && now() - (room.seen.get(user_id) ?? 0) <= stale_ms;
  }

  function state_for(room: room_record, user: mock_user): room_state {
    const opponent = other_of(room, user.id);
    const mine = room.fleets.get(user.id);
    const theirs = opponent ? room.fleets.get(opponent.id) : undefined;
    const over = room.status === 'finished' || room.status === 'abandoned';
    const opp_online = opponent ? connected(room, opponent.id) : false;
    return {
      code: room.code,
      status: room.status,
      role: room.host.id === user.id ? 'host' : 'guest',
      me: { id: user.id, nickname: user.nickname },
      opponent: opponent ? { id: opponent.id, nickname: opponent.nickname } : null,
      opponent_connected: opponent ? opp_online : false,
      opponent_abandon_at:
        opponent && !opp_online && (room.status === 'placing' || room.status === 'battle')
          ? iso((room.seen.get(opponent.id) ?? now()) + abandon_ms)
          : null,
      my_ready: !!mine,
      opponent_ready: !!theirs,
      my_ships: mine?.ships ?? null,
      turn_player_id: room.turn_player_id,
      turn_deadline: room.turn_deadline === null ? null : iso(room.turn_deadline),
      server_time: iso(now()),
      shots: room.shots.map((s) => ({ ...s })),
      winner_id: room.winner_id,
      end_reason: room.end_reason,
      rematch: { me: room.rematch.has(user.id), opponent: opponent ? room.rematch.has(opponent.id) : false },
      rematch_code: room.rematch_code,
      opponent_ships: over && theirs ? theirs.ships : null,
      rules: room.rules,
      loadouts: { me: room.loadouts.get(user.id) ?? null, opponent: opponent ? (room.loadouts.get(opponent.id) ?? null) : null },
    };
  }

  function do_shoot(room: room_record, user: mock_user, cell: unknown): shoot_response {
    if (room.status !== 'battle') fail(409, 'not_in_battle', 'La batalla aún no ha comenzado o ya terminó.');
    if (room.turn_player_id !== user.id) fail(409, 'not_your_turn', 'No es su turno.');
    const coord = typeof cell === 'string' ? label_to_coord(cell) : null;
    if (!coord) fail(400, 'invalid_cell', 'Casilla no válida.');
    const target = other_of(room, user.id)!;
    const target_fleet = room.fleets.get(target.id)!;
    const response = fire_at(target_fleet.board, coord);
    if (!response.ok) {
      if (response.error === 'already_shot') fail(409, 'cell_already_shot', 'Ya disparó a esa casilla.');
      fail(400, 'invalid_cell', 'Casilla no válida.');
    }
    // Desvío (misma semántica que el servidor): casilla de caída en agua no disparada; la apuntada no se marca.
    const defensa = room.rules === 'artefactos' ? room.loadouts.get(target.id) : undefined;
    if (defensa?.item_id === 'desvio' && response.result.outcome !== 'water') {
      const d = resolver_desvio({
        apuntada: coord_to_label(coord),
        casillas_buque: target_fleet.board.ships.flatMap((s) => s.cells.map(coord_to_label)),
        casillas_disparadas: room.shots.filter((s) => s.shooter_id === user.id).map((s) => s.cell),
        cargas: defensa.charges_left,
        rng: create_rng(Math.floor(random() * 0xffffffff)),
      });
      if (d.desviado) {
        defensa.charges_left = d.cargas;
        const fall = fire_at(target_fleet.board, label_to_coord(d.cae_en)!);
        if (fall.ok) target_fleet.board = fall.board;
        const dshot: room_shot = { n: room.shots.length + 1, shooter_id: user.id, cell: d.cae_en, result: 'water', deflected: true };
        room.shots.push(dshot);
        room.last_activity = now();
        emit({ type: 'shot_resolved', code: room.code, shot: dshot });
        room.turn_player_id = target.id;
        room.turn_deadline = now() + turn_ms;
        emit({ type: 'turn_changed', code: room.code, turn_player_id: target.id, turn_deadline: iso(room.turn_deadline), reason: 'shot' });
        return { result: 'water', game_over: false, deflected: true, cell: d.cae_en, deflect_charges_left: d.cargas };
      }
    }
    target_fleet.board = response.board;
    const ship_id = response.result.ship_name ? fleet_specs.find((f) => f.name_es === response.result.ship_name)?.id : undefined;
    const shot: room_shot = {
      n: room.shots.length + 1,
      shooter_id: user.id,
      cell: coord_to_label(coord),
      result: response.result.outcome,
      ...(ship_id ? { ship_id } : {}),
      ...(response.result.sunk_cells ? { sunk_cells: response.result.sunk_cells.map(coord_to_label) } : {}),
    };
    room.shots.push(shot);
    room.last_activity = now();
    emit({ type: 'shot_resolved', code: room.code, shot });
    const game_over = is_fleet_sunk(target_fleet.board);
    if (game_over) {
      finish(room, 'finished', user.id, 'victory');
    } else {
      room.turn_player_id = target.id;
      room.turn_deadline = now() + turn_ms;
      emit({ type: 'turn_changed', code: room.code, turn_player_id: target.id, turn_deadline: iso(room.turn_deadline), reason: 'shot' });
    }
    return { result: shot.result, ...(ship_id ? { ship_id } : {}), ...(shot.sunk_cells ? { sunk_cells: shot.sunk_cells } : {}), game_over };
  }

  function do_chat(room: room_record, user: mock_user, raw_body: unknown): { message: chat_message } {
    const text = typeof raw_body === 'string' ? raw_body.trim() : '';
    if (!text) fail(400, 'message_empty', 'El mensaje está vacío.');
    if (text.length > chat_max_length) fail(400, 'message_too_long', 'El mensaje supera los 280 caracteres.');
    const t = now();
    const log = (room.chat_log.get(user.id) ?? []).filter((x) => t - x < 60_000);
    const last = log[log.length - 1];
    if (last !== undefined && t - last < 1000) {
      const wait = Math.max(1, Math.ceil((1000 - (t - last)) / 1000));
      fail(429, 'rate_limited', `Espere ${wait} s antes de enviar otro mensaje.`, wait);
    }
    if (log.length >= 20) {
      const wait = Math.max(1, Math.ceil((60_000 - (t - log[0])) / 1000));
      fail(429, 'rate_limited', `Espere ${wait} s antes de enviar otro mensaje.`, wait);
    }
    log.push(t);
    room.chat_log.set(user.id, log);
    const message: chat_record = {
      id: `m${++message_seq}`,
      room_code: room.code,
      sender_id: user.id,
      sender_nickname: user.nickname,
      body: mask_insults(text),
      created_at: iso(t),
    };
    room.messages.push(message);
    // Forma real (CONTRATOS.md): { id, sender_id, body, created_at }; el servidor no manda el apodo.
    const { room_code: _unused, sender_nickname: _nick, ...public_message } = message;
    void _unused;
    void _nick;
    emit({ type: 'chat', code: room.code, message: public_message });
    return { message: public_message };
  }

  function handle(user: mock_user, method: http_method, full_path: string, body?: unknown): unknown {
    if (offline.has(user.id)) throw new TypeError('Failed to fetch');
    const [path, query = ''] = full_path.split('?');
    const params = new URLSearchParams(query);
    const input = (body ?? {}) as Record<string, unknown>;
    const route = `${method} ${path}`;

    if (route === 'GET /api/artefactos/inventario') {
      const qty = stock_of(user.id);
      return { items: qty > 0 ? [{ item_id: 'desvio', qty }] : [], equipment: { casco: null, estela: null, hundimiento: null } };
    }
    if (route === 'GET /api/artefactos/partidas') return artifact_matches(user, params.get('cursor'));

    if (route === 'POST /api/rooms') {
      const rules = input.rules ?? 'clasica';
      if (rules !== 'clasica' && rules !== 'artefactos') fail(400, 'invalid_request', 'La regla de la sala no es válida.');
      const room = create_record(user, null, rules as room_rules);
      return { code: room.code };
    }
    if (route === 'GET /api/rooms/info') {
      const r = get_room(params.get('code'));
      return { code: r.code, rules: r.rules, status: r.status, joinable: r.status === 'waiting' };
    }

    const code = method === 'GET' ? params.get('code') : input.code;
    const room = get_room(code);

    // Quien no participa (salvo para unirse) no ejecuta nada.
    if (route !== 'POST /api/rooms/join') require_member(room, user);
    if (is_member(room, user)) room.seen.set(user.id, now());
    sweep(room);

    switch (route) {
      case 'POST /api/rooms/join': {
        if (room.host.id === user.id) fail(409, 'cannot_join_own_room', 'Esa sala es suya.');
        if (room.guest?.id === user.id) return { code: room.code, rules: room.rules };
        if (room.guest || room.status !== 'waiting') fail(409, 'room_full', 'La sala ya tiene dos jugadores.');
        room.guest = user;
        room.status = 'placing';
        room.seen.set(user.id, now());
        room.last_activity = now();
        emit({ type: 'player_joined', code: room.code, guest: { id: user.id, nickname: user.nickname } });
        return { code: room.code, rules: room.rules };
      }
      case 'GET /api/rooms/state':
        return state_for(room, user);
      case 'POST /api/rooms/heartbeat':
        emit({ type: 'presence', code: room.code, user_id: user.id, online: true });
        return { ok: true };
      case 'POST /api/rooms/tick':
        return { ok: true };
      case 'POST /api/rooms/ready': {
        if (room.status !== 'placing') fail(409, 'wrong_phase', 'La flota solo se confirma durante el despliegue.');
        if (room.fleets.has(user.id)) fail(409, 'already_ready', 'Su flota ya está confirmada.');
        if (input.item !== undefined && input.item !== null) {
          if (room.rules !== 'artefactos') fail(409, 'items_not_allowed', 'Esta sala es clásica: no admite artículos.');
          if (input.item !== 'desvio') fail(400, 'invalid_request', 'La petición no es válida.');
        }
        const valid = validate_fleet(input.ships);
        if (!valid) fail(400, 'invalid_fleet', 'La flota no es válida.');
        if (input.item === 'desvio') {
          if (stock_of(user.id) < 1) fail(403, 'not_owned', 'No tiene ese artículo.');
          consume_desvio(user.id);
          room.loadouts.set(user.id, { item_id: 'desvio', charges_left: cargas_desvio });
        }
        room.fleets.set(user.id, valid);
        room.last_activity = now();
        emit({ type: 'player_ready', code: room.code, player_id: user.id });
        const declared = room.loadouts.get(user.id);
        if (declared) emit({ type: 'loadout_declared', code: room.code, player_id: user.id, item_id: declared.item_id, charges_left: declared.charges_left });
        if (room.fleets.size === 2) {
          const pick = options.first_turn ?? 'random';
          const first = pick === 'host' ? room.host : pick === 'guest' ? room.guest! : random() < 0.5 ? room.host : room.guest!;
          room.status = 'battle';
          room.turn_player_id = first.id;
          room.turn_deadline = now() + turn_ms;
          emit({ type: 'battle_started', code: room.code, turn_player_id: first.id, turn_deadline: iso(room.turn_deadline) });
        }
        return { ok: true };
      }
      case 'POST /api/rooms/shoot':
        return do_shoot(room, user, input.cell);
      case 'POST /api/rooms/abandon': {
        if (room.status === 'finished' || room.status === 'abandoned') return { ok: true };
        const winner = room.guest ? other_of(room, user.id)!.id : null;
        finish(room, 'abandoned', room.status === 'waiting' ? null : winner, 'abandon');
        return { ok: true };
      }
      case 'POST /api/rooms/rematch': {
        if (room.status !== 'finished' && room.status !== 'abandoned') fail(409, 'wrong_phase', 'La revancha solo se pide al terminar.');
        room.rematch.add(user.id);
        if (room.rematch.size === 2 && !room.rematch_code && room.guest) {
          const next = create_record(room.host, room.guest, room.rules); // hereda la regla; el artículo no se arrastra
          room.rematch_code = next.code;
        }
        emit({ type: 'resync', code: room.code });
        return { rematch_code: room.rematch_code };
      }
      case 'GET /api/rooms/chat':
        return { messages: room.messages.slice(-history_limit).map(({ room_code: _r, sender_nickname: _n, ...m }) => (void _r, void _n, m)) };
      case 'POST /api/rooms/chat':
        return do_chat(room, user, input.body);
      case 'POST /api/rooms/chat/report': {
        const message = room.messages.find((m) => m.id === input.message_id);
        if (!message) fail(404, 'message_not_found', 'El mensaje ya no existe.');
        if (message.sender_id === user.id) fail(400, 'cannot_report_self', 'No puede reportar sus propios mensajes.');
        room.reports.add(`${message.id}:${user.id}`);
        return { ok: true };
      }
      default:
        fail(404, 'not_found', 'Ruta desconocida.');
    }
  }

  return {
    transport_for(user) {
      return {
        async request<T>(method: http_method, path: string, body?: unknown): Promise<T> {
          await Promise.resolve(); // asíncrono como una petición real
          return handle(user, method, path, body) as T;
        },
      };
    },
    handle,
    events: bus.source,
    set_network(user_id, online) {
      if (online) offline.delete(user_id);
      else offline.add(user_id);
      for (const room of rooms.values()) {
        if (participants(room).some((p) => p.id === user_id)) {
          if (online) room.seen.set(user_id, now());
          emit({ type: 'presence', code: room.code, user_id, online });
        }
      }
    },
    advance(ms) {
      offset += ms;
    },
    clock: now,
    inspect(code) {
      const room = rooms.get(code.toUpperCase());
      return room ? { status: room.status, turn_player_id: room.turn_player_id, shots: room.shots.length, messages: room.messages.length } : null;
    },
  };
}
