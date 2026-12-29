/**
 * Máquina de estados de la sala (waiting → placing → battle → finished | abandoned).
 *
 * Todas las funciones son puras: reciben el estado, el reloj (`now`, ms epoch) y el RNG
 * como parámetros y devuelven el estado nuevo junto con los eventos públicos a emitir.
 * Quien persiste (endpoints) debe guardar `state` incluso cuando `ok` es false: una
 * petición rechazada puede haber aplicado antes una pérdida de turno o un abandono.
 */
import { articulos_de_sala, cargas_desvio, id_desvio, resolver_desvio } from '../../../src/engine/artefactos/desvio.js';
import type { rng } from '../../../src/engine/rng';
import { fail, make_error, ok, type api_error, type result } from '../errors.js';
import { generate_room_code } from './codes.js';
import { normalize_cell, resolve_shot, validate_fleet } from './room_engine.js';
import {
  disconnect_abandon_ms,
  disconnected_after_ms,
  inactive_room_ms,
  turn_limit_ms,
  type end_reason,
  type loadout,
  type match_state,
  type room,
  type room_event,
  type room_rules,
  type shot_record,
  type stored_fleet,
} from './types.js';

export type transition =
  | { ok: true; state: match_state; events: room_event[]; created?: match_state }
  | { ok: false; error: api_error; state: match_state; events: room_event[] };

const accepted = (state: match_state, events: room_event[] = [], created?: match_state): transition => ({
  ok: true,
  state,
  events,
  ...(created ? { created } : {}),
});
const rejected = (error: api_error, state: match_state, events: room_event[] = []): transition => ({ ok: false, error, state, events });

export const is_participant = (r: room, user_id: string): boolean => user_id === r.host_id || user_id === r.guest_id;
export const opponent_of = (r: room, user_id: string): string | null => (user_id === r.host_id ? r.guest_id : user_id === r.guest_id ? r.host_id : null);
const is_terminal = (r: room): boolean => r.status === 'finished' || r.status === 'abandoned';
const with_room = (m: match_state, patch: Partial<room>): match_state => ({ ...m, room: { ...m.room, ...patch } });

/* ───────────────────────── Crear y unirse ───────────────────────── */

export interface create_room_params {
  id: string;
  host_id: string;
  invited_id?: string | null;
  /** Regla de la sala (por defecto `clasica`); no cambia después. */
  rules?: room_rules;
  now: number;
  rng: rng;
  /** Comprueba si un código ya existe (la base de datos tiene además una restricción UNIQUE). */
  code_exists?: (code: string) => boolean;
}

export function create_room(p: create_room_params): match_state {
  const r: room = {
    id: p.id,
    code: generate_room_code(p.rng, p.code_exists),
    host_id: p.host_id,
    guest_id: null,
    invited_id: p.invited_id ?? null,
    status: 'waiting',
    turn_player_id: null,
    turn_deadline: null,
    winner_id: null,
    created_at: p.now,
    finished_at: null,
    shot_count: 0,
    host_seen_at: p.now,
    guest_seen_at: null,
    last_activity_at: p.now,
    host_rematch: false,
    guest_rematch: false,
    end_reason: null,
    rematch_code: null,
    rules: p.rules ?? 'clasica',
  };
  return { room: r, boards: {}, shots: [] };
}

export function join_room(m: match_state, user_id: string, now: number): transition {
  const expired = expire_match(m, now);
  const s = expired.state;
  const r = s.room;
  if (user_id === r.host_id) return rejected(make_error('cannot_join_own_room'), s, expired.events);
  if (r.guest_id === user_id) return accepted(s, expired.events); // reabrir el enlace: reconexión, sin cambios
  if (r.guest_id !== null) return rejected(make_error('room_full'), s, expired.events);
  if (r.status !== 'waiting') return rejected(make_error('room_closed'), s, expired.events);
  if (r.invited_id !== null && r.invited_id !== user_id) return rejected(make_error('not_invited'), s, expired.events);
  const next = with_room(s, { guest_id: user_id, status: 'placing', guest_seen_at: now, last_activity_at: now });
  return accepted(next, [...expired.events, { type: 'player_joined', player_id: user_id }]);
}

/* ───────────────────────── Despliegue y arranque ───────────────────────── */

/**
 * `item` (opcional): artículo de partida que el jugador declara. Solo salas «artefactos» (409 `items_not_allowed` en clásicas);
 * un id desconocido es 400 `invalid_request`. La posesión y el descuento del inventario los resuelve `rooms_guardar` (atómico con este `ready`).
 */
export function submit_fleet(m: match_state, user_id: string, ships: unknown, now: number, rng: rng, item?: unknown): transition {
  if (!is_participant(m.room, user_id)) return rejected(make_error('not_in_room'), m);
  const expired = expire_match(m, now);
  const s = expired.state;
  if (s.room.status !== 'placing') return rejected(make_error('wrong_phase'), s, expired.events);
  if (s.boards[user_id]) return rejected(make_error('already_ready'), s, expired.events);
  const declared = item === undefined || item === null ? null : item;
  if (declared !== null) {
    if (s.room.rules !== 'artefactos') return rejected(make_error('items_not_allowed'), s, expired.events);
    if (typeof declared !== 'string' || !articulos_de_sala.includes(declared)) return rejected(make_error('invalid_request'), s, expired.events);
  }
  const fleet = validate_fleet(ships);
  if (!fleet.ok) return rejected(fleet.error, s, expired.events);

  let next: match_state = { ...s, boards: { ...s.boards, [user_id]: fleet.value } };
  next = with_room(next, mark_seen(next.room, user_id, now, { last_activity_at: now }));
  const events: room_event[] = [...expired.events, { type: 'player_ready', player_id: user_id }];
  if (typeof declared === 'string') {
    const charges_left = declared === id_desvio ? cargas_desvio : 0;
    next = { ...next, loadouts: { ...next.loadouts, [user_id]: { item_id: declared, charges_left } } };
    events.push({ type: 'loadout_declared', player_id: user_id, item_id: declared, charges_left });
  }

  const r = next.room;
  if (r.guest_id && next.boards[r.host_id] && next.boards[r.guest_id]) {
    const first = rng.next() < 0.5 ? r.host_id : r.guest_id;
    const deadline = now + turn_limit_ms;
    next = with_room(next, { status: 'battle', turn_player_id: first, turn_deadline: deadline, host_seen_at: now, guest_seen_at: now });
    events.push({ type: 'battle_started', turn_player_id: first, turn_deadline: deadline });
  }
  return accepted(next, events);
}

function mark_seen(r: room, user_id: string, now: number, extra: Partial<room> = {}): Partial<room> {
  return { ...(user_id === r.host_id ? { host_seen_at: now } : { guest_seen_at: now }), ...extra };
}

/* ───────────────────────── Disparos ───────────────────────── */

/**
 * `rng` solo se usa si el defensor lleva Desvío con cargas (sala «artefactos»): el servidor pasa su propio generador, no reproducible por el cliente.
 * El disparo desviado se guarda como agua en la casilla de caída; la apuntada NO se marca y solo queda en `aimed_cell` (auditoría del servidor).
 */
export function shoot(m: match_state, user_id: string, raw_cell: unknown, now: number, rng?: rng): transition {
  if (!is_participant(m.room, user_id)) return rejected(make_error('not_in_room'), m);
  const expired = expire_match(m, now); // evaluación perezosa: primero la pérdida de turno
  const s = expired.state;
  const r = s.room;
  if (r.status !== 'battle') return rejected(make_error('wrong_phase'), s, expired.events);
  if (r.turn_player_id !== user_id) return rejected(make_error('not_your_turn'), s, expired.events);

  const opponent = opponent_of(r, user_id)!;
  const target = s.boards[opponent];
  if (!target) return rejected(make_error('wrong_phase'), s, expired.events);
  const prior = s.shots.filter((x) => x.shooter_id === user_id);
  const resolved = resolve_shot(target, prior, raw_cell);
  if (!resolved.ok) return rejected(resolved.error, s, expired.events);

  const defensa = r.rules === 'artefactos' ? s.loadouts?.[opponent] : undefined;
  const apunta_a_buque = resolved.value.result !== 'water';
  if (defensa?.item_id === id_desvio && defensa.charges_left > 0 && apunta_a_buque && !rng) throw new Error('shoot: falta el generador aleatorio del servidor');
  const desvio =
    defensa?.item_id === id_desvio && apunta_a_buque && rng
      ? resolver_desvio({
          apuntada: resolved.value.cell,
          casillas_buque: target.flatMap((b) => b.cells),
          casillas_disparadas: prior.map((x) => x.cell),
          cargas: defensa.charges_left,
          rng,
        })
      : null;

  const shot: shot_record = desvio?.desviado
    ? {
        n: r.shot_count + 1,
        shooter_id: user_id,
        cell: desvio.cae_en,
        result: 'water',
        ship_id: null,
        deflected: true,
        aimed_cell: resolved.value.cell,
        audit: { charges_after: desvio.cargas, candidates: desvio.candidatas },
      }
    : {
        n: r.shot_count + 1,
        shooter_id: user_id,
        cell: resolved.value.cell,
        result: resolved.value.result,
        ship_id: resolved.value.ship_id,
      };
  const events: room_event[] = [
    ...expired.events,
    {
      type: 'shot_resolved',
      n: shot.n,
      shooter_id: user_id,
      cell: shot.cell,
      result: shot.result,
      ship_id: shot.ship_id,
      ...(!desvio?.desviado && resolved.value.sunk_cells ? { sunk_cells: resolved.value.sunk_cells } : {}),
      ...(desvio?.desviado ? { deflected: true as const, deflect_charges_left: desvio.cargas } : {}),
    },
  ];
  const base: match_state = {
    ...s,
    shots: [...s.shots, shot],
    ...(desvio?.desviado ? { loadouts: { ...s.loadouts, [opponent]: { ...defensa!, charges_left: desvio.cargas } } } : {}),
  };
  const seen = mark_seen(r, user_id, now, { shot_count: shot.n, last_activity_at: now });

  if (!desvio?.desviado && resolved.value.game_over) {
    const next = with_room(base, { ...seen, status: 'finished', winner_id: user_id, end_reason: 'victory', finished_at: now, turn_player_id: null, turn_deadline: null });
    return accepted(next, [...events, { type: 'game_over', winner_id: user_id, reason: 'victory' }]);
  }
  const deadline = now + turn_limit_ms;
  const next = with_room(base, { ...seen, turn_player_id: opponent, turn_deadline: deadline });
  return accepted(next, [...events, { type: 'turn_changed', turn_player_id: opponent, turn_deadline: deadline, reason: 'shot' }]);
}

/* ───────────────────────── Tiempos, latidos y abandono ───────────────────────── */

function finish_by_abandon(m: match_state, loser_id: string, reason: end_reason, now: number): { state: match_state; events: room_event[] } {
  const winner = opponent_of(m.room, loser_id);
  const state = with_room(m, { status: 'abandoned', winner_id: winner, end_reason: reason, finished_at: now, turn_player_id: null, turn_deadline: null });
  return { state, events: [{ type: 'game_over', winner_id: winner, reason }] };
}

/**
 * Aplica las transiciones por tiempo (turno vencido, desconexión > 2 min, sala inactiva > 30 min).
 * Idempotente: repetirla con el mismo `now` no cambia nada. Es lo que ejecutan `tick`,
 * `expire_rooms()` y, de forma perezosa, las demás peticiones.
 */
export function expire_match(m: match_state, now: number): { state: match_state; events: room_event[] } {
  const r = m.room;
  if (r.status === 'waiting' || r.status === 'placing') {
    if (now - r.last_activity_at > inactive_room_ms) {
      const state = with_room(m, { status: 'abandoned', winner_id: null, end_reason: 'inactive', finished_at: now });
      return { state, events: [{ type: 'game_over', winner_id: null, reason: 'inactive' }] };
    }
    return { state: m, events: [] };
  }
  if (r.status !== 'battle' || !r.guest_id) return { state: m, events: [] };

  const idle_host = now - (r.host_seen_at ?? r.last_activity_at);
  const idle_guest = now - (r.guest_seen_at ?? r.last_activity_at);
  const host_gone = idle_host > disconnect_abandon_ms;
  const guest_gone = idle_guest > disconnect_abandon_ms;
  if (host_gone || guest_gone) {
    let loser = host_gone ? r.host_id : r.guest_id;
    if (host_gone && guest_gone) loser = idle_host > idle_guest ? r.host_id : idle_guest > idle_host ? r.guest_id : (r.turn_player_id ?? r.host_id);
    return finish_by_abandon(m, loser, 'timeout_abandon', now);
  }
  if (r.turn_deadline !== null && r.turn_player_id !== null && now >= r.turn_deadline) {
    const next_player = opponent_of(r, r.turn_player_id)!;
    const deadline = now + turn_limit_ms;
    const state = with_room(m, { turn_player_id: next_player, turn_deadline: deadline });
    return { state, events: [{ type: 'turn_changed', turn_player_id: next_player, turn_deadline: deadline, reason: 'timeout' }] };
  }
  return { state: m, events: [] };
}

/** `POST /api/rooms/tick`: idempotente, no falla nunca. */
export function tick(m: match_state, now: number): transition {
  const e = expire_match(m, now);
  return accepted(e.state, e.events);
}

/** `POST /api/rooms/heartbeat`. El latido no cuenta como actividad de la sala (solo prueba presencia). */
export function heartbeat(m: match_state, user_id: string, now: number): transition {
  if (!is_participant(m.room, user_id)) return rejected(make_error('not_in_room'), m);
  const e = expire_match(m, now);
  if (is_terminal(e.state.room)) return accepted(e.state, e.events);
  return accepted(with_room(e.state, mark_seen(e.state.room, user_id, now)), e.events);
}

/** Abandono voluntario: en batalla pierde quien abandona; antes de la batalla la sala se cierra sin ganador. */
export function abandon(m: match_state, user_id: string, now: number): transition {
  if (!is_participant(m.room, user_id)) return rejected(make_error('not_in_room'), m);
  const e = expire_match(m, now);
  const r = e.state.room;
  if (r.status === 'battle') {
    const f = finish_by_abandon(e.state, user_id, 'abandon', now);
    return accepted(f.state, [...e.events, ...f.events]);
  }
  if (r.status === 'waiting' || r.status === 'placing') {
    const state = with_room(e.state, { status: 'abandoned', winner_id: null, end_reason: 'abandon', finished_at: now });
    return accepted(state, [...e.events, { type: 'game_over', winner_id: null, reason: 'abandon' }]);
  }
  return rejected(make_error('wrong_phase'), e.state, e.events);
}

/* ───────────────────────── Revancha ───────────────────────── */

export interface rematch_params {
  new_room_id: string;
  now: number;
  rng: rng;
  code_exists?: (code: string) => boolean;
}

/** Revancha: la sala nueva (en `placing`) se crea cuando ambos la piden; viene en `created`. */
export function request_rematch(m: match_state, user_id: string, p: rematch_params): transition {
  if (!is_participant(m.room, user_id)) return rejected(make_error('not_in_room'), m);
  const r = m.room;
  if (r.status !== 'finished' || !r.guest_id) return rejected(make_error('wrong_phase'), m);
  const is_host = user_id === r.host_id;
  if (r.rematch_code) return accepted(m); // ya creada: petición repetida sin efecto
  const flags = { host_rematch: r.host_rematch || is_host, guest_rematch: r.guest_rematch || !is_host };
  const already = is_host ? r.host_rematch : r.guest_rematch;
  const next = with_room(m, flags);
  const events: room_event[] = already ? [] : [{ type: 'rematch_requested', player_id: user_id }];
  if (!(flags.host_rematch && flags.guest_rematch)) return accepted(next, events);

  // La revancha hereda la regla; el artículo NO se arrastra (hay que declararlo de nuevo).
  const created = create_room({ id: p.new_room_id, host_id: r.host_id, rules: r.rules, now: p.now, rng: p.rng, code_exists: p.code_exists });
  const placing: match_state = {
    ...created,
    room: { ...created.room, guest_id: r.guest_id, status: 'placing', guest_seen_at: p.now },
  };
  return accepted(with_room(next, { rematch_code: placing.room.code }), [...events, { type: 'rematch_created', code: placing.room.code }], placing);
}

/* ───────────────────────── Vistas ───────────────────────── */

export interface shot_view {
  n: number;
  cell: string;
  result: shot_record['result'];
  ship_id: shot_record['ship_id'];
  /** Solo presente (true) si el misil fue desviado: `cell` es donde cayó, en agua. */
  deflected?: true;
}

/** Lo que un jugador puede ver: su flota completa y, del rival, solo resultados y buques hundidos. */
export interface player_view {
  code: string;
  status: room['status'];
  you_id: string;
  opponent_id: string | null;
  turn_player_id: string | null;
  turn_deadline: number | null;
  winner_id: string | null;
  end_reason: end_reason | null;
  shot_count: number;
  you_ready: boolean;
  opponent_ready: boolean;
  own_fleet: stored_fleet | null;
  shots_received: shot_view[];
  shots_fired: shot_view[];
  sunk_enemy: Array<{ ship_id: string; cells: string[] }>;
  opponent_disconnected: boolean;
  /** Segundos hasta el abandono del rival desconectado (cuenta atrás); null si está conectado. */
  opponent_abandon_in_s: number | null;
  rematch: { you: boolean; opponent: boolean; code: string | null };
  /** Regla de la sala («clasica» o «artefactos»). */
  rules: room_rules;
  /** Artículos declarados: el del jugador y el del rival (ambos públicos desde `ready`). */
  loadouts: { you: loadout | null; opponent: loadout | null };
}

const to_view = (s: shot_record): shot_view => ({
  n: s.n,
  cell: s.cell,
  result: s.result,
  ship_id: s.ship_id,
  ...(s.deflected ? { deflected: true as const } : {}),
});

/** `GET /api/rooms/state`. Un usuario ajeno recibe `room_full` y ningún dato. */
export function view_for_player(m: match_state, user_id: string, now: number): result<player_view> {
  const r = m.room;
  if (!is_participant(r, user_id)) return fail('room_full');
  const opponent = opponent_of(r, user_id);
  const fired = m.shots.filter((x) => x.shooter_id === user_id);
  const opponent_fleet = opponent ? m.boards[opponent] : undefined;
  const sunk_enemy = fired
    .filter((x) => x.result === 'sunk')
    .map((x) => ({ ship_id: x.ship_id as string, cells: opponent_fleet?.find((s) => s.id === x.ship_id)?.cells ?? [] }));

  const opponent_seen = opponent === r.host_id ? r.host_seen_at : r.guest_seen_at;
  const idle = opponent ? now - (opponent_seen ?? r.last_activity_at) : 0;
  const disconnected = r.status === 'battle' && opponent !== null && idle > disconnected_after_ms;
  const is_host = user_id === r.host_id;
  return ok({
    code: r.code,
    status: r.status,
    you_id: user_id,
    opponent_id: opponent,
    turn_player_id: r.turn_player_id,
    turn_deadline: r.turn_deadline,
    winner_id: r.winner_id,
    end_reason: r.end_reason,
    shot_count: r.shot_count,
    you_ready: Boolean(m.boards[user_id]),
    opponent_ready: opponent ? Boolean(m.boards[opponent]) : false,
    own_fleet: m.boards[user_id] ?? null,
    shots_received: m.shots.filter((x) => x.shooter_id !== user_id).map(to_view),
    shots_fired: fired.map(to_view),
    sunk_enemy,
    opponent_disconnected: disconnected,
    opponent_abandon_in_s: disconnected ? Math.max(0, Math.ceil((disconnect_abandon_ms - idle) / 1000)) : null,
    rematch: { you: is_host ? r.host_rematch : r.guest_rematch, opponent: is_host ? r.guest_rematch : r.host_rematch, code: r.rematch_code },
    rules: r.rules ?? 'clasica',
    loadouts: { you: m.loadouts?.[user_id] ?? null, opponent: opponent ? (m.loadouts?.[opponent] ?? null) : null },
  });
}

/** Flotas completas: solo tras `game_over` (sala `finished` o `abandoned`) y solo para participantes. */
export function reveal_fleets(m: match_state, user_id: string): result<{ own: stored_fleet | null; opponent: stored_fleet | null }> {
  if (!is_participant(m.room, user_id)) return fail('not_in_room');
  if (!is_terminal(m.room)) return fail('game_not_over');
  const opponent = opponent_of(m.room, user_id);
  return ok({ own: m.boards[user_id] ?? null, opponent: opponent ? (m.boards[opponent] ?? null) : null });
}

/** Normaliza una casilla recibida (reexportado para los endpoints). */
export { normalize_cell };
