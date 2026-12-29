/**
 * Endpoints `api/rooms/*`: envoltorios delgados sobre la lógica pura de `room_state.ts`.
 * Cada petición: JWT → cargar sala → aplicar la transición pura → guardar de forma atómica
 * (versión + restricción única de `n`) → emitir eventos públicos. Si pierde la carrera recarga y
 * reintenta; la segunda pasada ve el estado nuevo y rechaza con el código estable que toque.
 * Nunca se devuelve el tablero del rival: solo `view_for_player` y, tras `game_over`, `reveal_fleets`.
 */
import type { rng } from '../../../src/engine/rng.js';
import { ApiError } from '../errores.js';
import { make_error, type api_error } from '../errors.js';
import { ConEstado, crear_handler, type contexto_api, type metodo_http } from '../handler.js';
import { normalize_room_code, is_valid_room_code } from './codes.js';
import {
  abandon,
  create_room,
  heartbeat,
  is_participant,
  join_room,
  request_rematch,
  reveal_fleets,
  shoot,
  submit_fleet,
  tick,
  view_for_player,
  type transition,
} from './room_state.js';
import type { almacen_salas, cargada, emisor_salas, friendship_lookup } from './almacen.js';
import { room_rules_validas, type match_state, type room_event, type room_rules } from './types.js';

export interface dependencias_salas {
  almacen: almacen_salas;
  emisor: emisor_salas;
  amistades: friendship_lookup;
  /** ms Unix. */
  ahora(): number;
  rng(): rng;
  nuevo_id(): string;
  /**
   * Índice ciego (HMAC por usuario) de la declaración de artículo de una sala: la base no guarda ids en claro. Solo hace falta para salas
   * «artefactos»; sin él (o sin clave de cifrado configurada) declarar un artículo falla cerrado con `config_error`.
   */
  indice_sala?(user_id: string, room_id: string): string;
}

const max_intentos = 4;

export function a_api_error(e: api_error): ApiError {
  const error = new ApiError(e.code, e.message);
  if (e.retry_after_s !== undefined) error.retry_after_s = e.retry_after_s;
  return error;
}

export function objeto(body: unknown): Record<string, unknown> {
  if (typeof body === 'string') {
    try {
      const v: unknown = JSON.parse(body);
      return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
}

const mensajes_rechazo: Record<string, string> = {
  not_owned: 'No tienes ese artículo.',
  items_not_allowed: 'Esta sala es clásica: no admite artículos.',
  invalid_request: 'La petición no es válida.',
};

/** `rules` de `create` y `challenge`: ausente = `clasica`; cualquier otro valor es `invalid_request`. */
export function leer_reglas(valor: unknown): room_rules {
  if (valor === undefined || valor === null) return 'clasica';
  if (typeof valor === 'string' && (room_rules_validas as readonly string[]).includes(valor)) return valor as room_rules;
  throw new ApiError('invalid_request', 'La regla de la sala no es válida.');
}

export const un_valor = (v: string | string[] | undefined): unknown => (Array.isArray(v) ? v[0] : v);

export function codigo_de(valor: unknown): string {
  if (typeof valor !== 'string') throw new ApiError('invalid_request', 'Falta el código de sala.');
  const code = normalize_room_code(valor);
  if (!is_valid_room_code(code)) throw new ApiError('room_not_found', 'La sala no existe.');
  return code;
}

export function crear_handlers_salas(deps: dependencias_salas) {
  async function emitir(code: string, eventos: room_event[]): Promise<void> {
    if (!eventos.length) return;
    try {
      await deps.emisor.emitir(code, eventos);
    } catch {
      /* el tiempo real es best-effort: el estado ya está guardado y `state` lo recupera */
    }
  }

  /** Carga, aplica `op`, guarda (reintentando si pierde la carrera) y emite. Persiste incluso si la acción se rechaza. */
  async function mutar(code: string, op: (m: match_state, now: number) => transition): Promise<{ t: transition; prev: cargada }> {
    for (let intento = 0; intento < max_intentos; intento++) {
      const prev = await deps.almacen.cargar(code);
      if (!prev) throw new ApiError('room_not_found', 'La sala no existe.');
      const t = op(prev.state, deps.ahora());
      const cambio = t.state !== prev.state || Boolean(t.ok && t.created);
      if (cambio) {
        const declarados = Object.keys(t.state.loadouts ?? {}).filter((id) => !(id in (prev.state.loadouts ?? {})));
        let ref_idx: Record<string, string> | undefined;
        if (declarados.length) {
          if (!deps.indice_sala) throw new ApiError('config_error', 'Servicio no disponible.', 500);
          ref_idx = Object.fromEntries(declarados.map((id) => [id, deps.indice_sala!(id, prev.state.room.id)]));
        }
        const guardado = await deps.almacen.guardar({
          prev,
          next: t.state,
          ...(t.ok && t.created ? { created: t.created } : {}),
          ...(ref_idx ? { ref_idx } : {}),
        });
        if (typeof guardado === 'object') throw new ApiError(guardado.error, mensajes_rechazo[guardado.error]); // la base revirtió todo (p. ej. not_owned)
        if (!guardado) continue;
      }
      await emitir(code, t.events);
      return { t, prev };
    }
    throw new ApiError('conflict', 'La sala está ocupada; inténtalo de nuevo.');
  }

  function exigir_ok(t: transition): asserts t is Extract<transition, { ok: true }> {
    if (!t.ok) throw a_api_error(t.error);
  }

  function exigir_participante(m: match_state, user_id: string): void {
    if (!is_participant(m.room, user_id)) throw new ApiError('not_in_room', 'No participas en esta sala.');
  }

  async function crear_sala(user_id: string, invited_id: string | null, rules: room_rules = 'clasica'): Promise<string> {
    for (let i = 0; i < 6; i++) {
      const state = create_room({ id: deps.nuevo_id(), host_id: user_id, invited_id, rules, now: deps.ahora(), rng: deps.rng() });
      if (await deps.almacen.guardar({ prev: null, next: null, created: state })) return state.room.code;
    }
    throw new ApiError('conflict', 'No fue posible crear la sala; inténtalo de nuevo.');
  }

  const post: metodo_http[] = ['POST'];

  return {
    create: crear_handler({
      metodos: post,
      async ejecutar(ctx) {
        return new ConEstado(201, { code: await crear_sala(ctx.user_id, null, leer_reglas(objeto(ctx.body).rules)) });
      },
    }),

    join: crear_handler({
      metodos: post,
      async ejecutar(ctx) {
        const code = codigo_de(objeto(ctx.body).code);
        const { t } = await mutar(code, (m, now) => join_room(m, ctx.user_id, now));
        exigir_ok(t);
        return { code, status: t.state.room.status, rules: t.state.room.rules ?? 'clasica' };
      },
    }),

    /** GET info?code → { code, rules, status }: la regla de una sala por código (el invitado la ve antes de unirse). Nada del tablero. */
    info: crear_handler({
      metodos: ['GET'],
      async ejecutar(ctx) {
        const code = codigo_de(un_valor(ctx.query.code));
        const prev = await deps.almacen.cargar(code);
        if (!prev) throw new ApiError('room_not_found', 'La sala no existe.');
        const r = prev.state.room;
        // Si la sala es de un reto a otra persona, un tercero no la ve (mismo mensaje que si no existiera).
        if (r.invited_id !== null && ![r.host_id, r.guest_id, r.invited_id].includes(ctx.user_id)) throw new ApiError('room_not_found', 'La sala no existe.');
        return { code: r.code, rules: r.rules ?? 'clasica', status: r.status, joinable: r.status === 'waiting' };
      },
    }),

    ready: crear_handler({
      metodos: post,
      async ejecutar(ctx) {
        const b = objeto(ctx.body);
        const code = codigo_de(b.code);
        const { t } = await mutar(code, (m, now) => submit_fleet(m, ctx.user_id, b.ships, now, deps.rng(), b.item));
        exigir_ok(t);
        const inicio = t.events.find((e) => e.type === 'battle_started');
        return {
          ok: true,
          status: t.state.room.status,
          ...(inicio ? { turn_player_id: inicio.turn_player_id, turn_deadline: inicio.turn_deadline } : {}),
        };
      },
    }),

    shoot: crear_handler({
      metodos: post,
      async ejecutar(ctx) {
        const b = objeto(ctx.body);
        const code = codigo_de(b.code);
        const { t } = await mutar(code, (m, now) => shoot(m, ctx.user_id, b.cell, now, deps.rng()));
        exigir_ok(t);
        const e = t.events.find((x): x is Extract<room_event, { type: 'shot_resolved' }> => x.type === 'shot_resolved' && x.shooter_id === ctx.user_id);
        if (!e) throw new ApiError('internal_error', 'Error interno del servidor.');
        return {
          n: e.n,
          result: e.result,
          ship_id: e.ship_id,
          ...(e.sunk_cells ? { sunk_cells: e.sunk_cells } : {}),
          // Desvío: `cell` es donde cayó (agua). Único dato extra: que la apuntada estaba ocupada.
          ...(e.deflected ? { cell: e.cell, deflected: true, deflect_charges_left: e.deflect_charges_left } : {}),
          game_over: t.state.room.status === 'finished',
          ...(t.state.room.winner_id ? { winner_id: t.state.room.winner_id } : {}),
          turn_player_id: t.state.room.turn_player_id,
          turn_deadline: t.state.room.turn_deadline,
        };
      },
    }),

    state: crear_handler({
      metodos: ['GET'],
      async ejecutar(ctx) {
        const code = codigo_de(un_valor(ctx.query.code));
        const { t } = await mutar(code, (m, now) => (is_participant(m.room, ctx.user_id) ? tick(m, now) : { ok: true, state: m, events: [] }));
        exigir_participante(t.state, ctx.user_id);
        const now = deps.ahora();
        const vista = view_for_player(t.state, ctx.user_id, now);
        if (!vista.ok) throw a_api_error(vista.error);
        const flotas = reveal_fleets(t.state, ctx.user_id);
        return { ...vista.value, server_now: now, ...(flotas.ok ? { fleets: flotas.value } : {}) };
      },
    }),

    heartbeat: crear_handler({
      metodos: post,
      async ejecutar(ctx) {
        const code = codigo_de(objeto(ctx.body).code);
        const { t } = await mutar(code, (m, now) => heartbeat(m, ctx.user_id, now));
        exigir_ok(t);
        return { ok: true, status: t.state.room.status, server_now: deps.ahora() };
      },
    }),

    tick: crear_handler({
      metodos: post,
      async ejecutar(ctx) {
        const code = codigo_de(objeto(ctx.body).code);
        const { t } = await mutar(code, (m, now) => (is_participant(m.room, ctx.user_id) ? tick(m, now) : { ok: true, state: m, events: [] }));
        exigir_participante(t.state, ctx.user_id);
        return {
          ok: true,
          status: t.state.room.status,
          turn_player_id: t.state.room.turn_player_id,
          turn_deadline: t.state.room.turn_deadline,
          server_now: deps.ahora(),
        };
      },
    }),

    abandon: crear_handler({
      metodos: post,
      async ejecutar(ctx) {
        const code = codigo_de(objeto(ctx.body).code);
        const { t } = await mutar(code, (m, now) => abandon(m, ctx.user_id, now));
        exigir_ok(t);
        return { ok: true, status: t.state.room.status };
      },
    }),

    rematch: crear_handler({
      metodos: post,
      async ejecutar(ctx) {
        const code = codigo_de(objeto(ctx.body).code);
        const { t } = await mutar(code, (m, now) => request_rematch(m, ctx.user_id, { new_room_id: deps.nuevo_id(), now, rng: deps.rng() }));
        exigir_ok(t);
        const room = t.state.room;
        const es_anfitrion = ctx.user_id === room.host_id;
        return {
          ok: true,
          you_requested: es_anfitrion ? room.host_rematch : room.guest_rematch,
          opponent_requested: es_anfitrion ? room.guest_rematch : room.host_rematch,
          rematch_code: room.rematch_code,
        };
      },
    }),

    challenge: crear_handler({
      metodos: post,
      async ejecutar(ctx: contexto_api) {
        const amigo = objeto(ctx.body).friend_id;
        if (typeof amigo !== 'string' || !/^[0-9a-f-]{36}$/i.test(amigo)) throw new ApiError('invalid_request', 'Indica el amigo al que retar.');
        if (amigo === ctx.user_id) throw new ApiError('not_friends', 'Solo puedes retar a amigos.');
        // Bloqueado, pendiente o inexistente se responden igual: no se revela quién bloqueó.
        if ((await deps.amistades.estado(ctx.user_id, amigo)) !== 'accepted') throw a_api_error(make_error('not_friends'));
        const rules = leer_reglas(objeto(ctx.body).rules);
        const code = await crear_sala(ctx.user_id, amigo, rules);
        try {
          await deps.emisor.notificar(amigo, { type: 'challenge_received', code, from_id: ctx.user_id, ...(rules === 'artefactos' ? { rules } : {}) });
        } catch {
          /* best-effort: el amigo también puede entrar con el código */
        }
        return new ConEstado(201, { code });
      },
    }),
  };
}

export type handlers_salas = ReturnType<typeof crear_handlers_salas>;
