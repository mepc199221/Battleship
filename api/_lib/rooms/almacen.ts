/**
 * Puertos de almacenamiento, tiempo real y amistades de los endpoints de salas, más el adaptador
 * que habla con las funciones SQL de `0005_salas.sql` (`rooms_load` / `rooms_save`).
 * Los módulos puros (`room_state.ts`) no conocen nada de esto; los endpoints lo reciben inyectado.
 */
import type { match_result_record } from '../ranking/types.js';
import { build_match_result } from './match_result.js';
import type { match_state, room_event, room_rules, shot_record } from './types.js';

/** Estado cargado junto con su versión (concurrencia optimista). */
export interface cargada {
  state: match_state;
  rev: number;
}

export interface operacion_guardado {
  /** Estado cargado; `null` cuando solo se crea una sala. */
  prev: cargada | null;
  next: match_state | null;
  /** Sala nueva creada por la transición (revancha) o por `create`/`challenge`. */
  created?: match_state;
  /** Índice ciego de la declaración de sala por jugador (solo los que declaran un artículo en esta transición). */
  ref_idx?: Record<string, string>;
}

/** Errores que decide la base de forma atómica al guardar (artículo no poseído, etc.). */
export interface guardado_rechazado {
  error: 'not_owned' | 'items_not_allowed' | 'invalid_request';
}

export interface almacen_salas {
  cargar(code: string): Promise<cargada | null>;
  /**
   * `true` si se aplicó TODO (sala, artículo, cargas, auditoría, resultado, devolución); `false` si perdió la carrera (versión, `n` o código
   * repetidos: no queda nada y se recarga y reintenta); `{ error }` si la base rechazó la declaración (se revierte también el `ready`).
   */
  guardar(op: operacion_guardado): Promise<boolean | guardado_rechazado>;
}

/** Evento `chat` de `room:<code>`: el mensaje ya filtrado (fecha ISO). */
export interface evento_chat {
  type: 'chat';
  message: { id: string; sender_id: string; body: string; created_at: string };
}

/** Emisor de eventos públicos (Supabase Realtime Broadcast en producción). */
export interface emisor_salas {
  emitir(code: string, eventos: Array<room_event | evento_chat>): Promise<void>;
  /** Aviso privado a un usuario (invitación de reto) en su canal personal. */
  notificar(user_id: string, aviso: { type: 'challenge_received'; code: string; from_id: string; rules?: room_rules }): Promise<void>;
}

export type estado_amistad = 'accepted' | 'blocked' | 'pending' | 'none';

/** Consulta de amistades (la tabla la crea otro cambio). Mock en pruebas. */
export interface friendship_lookup {
  estado(a: string, b: string): Promise<estado_amistad>;
}

/** Llamada a una función SQL con nombre; en producción `supabase.rpc`, en pruebas PGlite. */
export type rpc_sql = (funcion: 'rooms_load' | 'rooms_guardar' | 'rooms_info' | 'rooms_historial_artefactos', args: Record<string, unknown>) => Promise<unknown>;

export function almacen_por_rpc(rpc: rpc_sql): almacen_salas {
  return {
    async cargar(code) {
      const r = (await rpc('rooms_load', { p_code: code })) as { rev: number; room: match_state['room']; boards: match_state['boards']; shots: match_state['shots']; loadouts?: match_state['loadouts'] } | null;
      if (!r) return null;
      const loadouts = r.loadouts && Object.keys(r.loadouts).length ? { loadouts: r.loadouts } : {};
      return { rev: r.rev, state: { room: { ...r.room, rules: r.room.rules ?? 'clasica' }, boards: r.boards ?? {}, shots: (r.shots ?? []).map((s) => (s.deflected ? s : { n: s.n, shooter_id: s.shooter_id, cell: s.cell, result: s.result, ship_id: s.ship_id })), ...loadouts } };
    },
    async guardar(op) {
      const { prev, next, created, ref_idx } = op;
      let payload: Record<string, unknown>;
      if (prev && next) {
        const was_open = prev.state.room.status !== 'finished' && prev.state.room.status !== 'abandoned';
        const result: match_result_record | null = was_open ? build_match_result(next) : null;
        const nuevos: shot_record[] = next.shots.slice(prev.state.shots.length);
        const antes = prev.state.loadouts ?? {};
        const ahora = next.loadouts ?? {};
        const declaraciones = Object.keys(ahora)
          .filter((id) => !(id in antes))
          .map((player_id) => ({ player_id, item_id: ahora[player_id].item_id, charges: ahora[player_id].charges_left, ref_idx: ref_idx?.[player_id] }));
        const cargas = Object.keys(ahora)
          .filter((id) => id in antes && ahora[id].charges_left !== antes[id].charges_left)
          .map((player_id) => ({ player_id, charges_left: ahora[player_id].charges_left }));
        const auditoria = nuevos
          .filter((x) => x.deflected && x.aimed_cell && x.audit)
          .map((x) => ({ n: x.n, shooter_id: x.shooter_id, aimed_cell: x.aimed_cell, landed_cell: x.cell, charges_after: x.audit!.charges_after, candidates: x.audit!.candidates }));
        payload = {
          expected_rev: prev.rev,
          room: next.room,
          new_boards: Object.keys(next.boards)
            .filter((id) => !(id in prev.state.boards))
            .map((player_id) => ({ player_id, ships: next.boards[player_id] })),
          new_shots: nuevos.map(({ n, shooter_id, cell, result, ship_id }) => ({ n, shooter_id, cell, result, ship_id })),
          result,
          ...(declaraciones.length ? { new_loadouts: declaraciones } : {}),
          ...(cargas.length ? { loadout_updates: cargas } : {}),
          ...(auditoria.length ? { new_audits: auditoria } : {}),
        };
      } else {
        payload = { room: null };
      }
      if (created) payload.created = { room: created.room };
      const r = await rpc('rooms_guardar', { payload });
      if (r === true) return true;
      if (r && typeof r === 'object' && 'error' in r) return { error: (r as guardado_rechazado).error };
      return false;
    },
  };
}
