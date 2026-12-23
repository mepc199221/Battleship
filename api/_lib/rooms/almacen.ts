/**
 * Puertos de almacenamiento, tiempo real y amistades de los endpoints de salas, más el adaptador
 * que habla con las funciones SQL de `0005_salas.sql` (`rooms_load` / `rooms_save`).
 * Los módulos puros (`room_state.ts`) no conocen nada de esto; los endpoints lo reciben inyectado.
 */
import type { match_result_record } from '../ranking/types.js';
import { build_match_result } from './match_result.js';
import type { match_state, room_event } from './types.js';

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
}

export interface almacen_salas {
  cargar(code: string): Promise<cargada | null>;
  /** `false` si perdió la carrera (versión, `n` o código repetidos): se recarga y se reintenta. */
  guardar(op: operacion_guardado): Promise<boolean>;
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
  notificar(user_id: string, aviso: { type: 'challenge_received'; code: string; from_id: string }): Promise<void>;
}

export type estado_amistad = 'accepted' | 'blocked' | 'pending' | 'none';

/** Consulta de amistades (la tabla la crea otro cambio). Mock en pruebas. */
export interface friendship_lookup {
  estado(a: string, b: string): Promise<estado_amistad>;
}

/** Llamada a una función SQL con nombre; en producción `supabase.rpc`, en pruebas PGlite. */
export type rpc_sql = (funcion: 'rooms_load' | 'rooms_save', args: Record<string, unknown>) => Promise<unknown>;

export function almacen_por_rpc(rpc: rpc_sql): almacen_salas {
  return {
    async cargar(code) {
      const r = (await rpc('rooms_load', { p_code: code })) as { rev: number; room: match_state['room']; boards: match_state['boards']; shots: match_state['shots'] } | null;
      if (!r) return null;
      return { rev: r.rev, state: { room: r.room, boards: r.boards ?? {}, shots: r.shots ?? [] } };
    },
    async guardar(op) {
      const { prev, next, created } = op;
      let payload: Record<string, unknown>;
      if (prev && next) {
        const was_open = prev.state.room.status !== 'finished' && prev.state.room.status !== 'abandoned';
        const result: match_result_record | null = was_open ? build_match_result(next) : null;
        payload = {
          expected_rev: prev.rev,
          room: next.room,
          new_boards: Object.keys(next.boards)
            .filter((id) => !(id in prev.state.boards))
            .map((player_id) => ({ player_id, ships: next.boards[player_id] })),
          new_shots: next.shots.slice(prev.state.shots.length),
          result,
        };
      } else {
        payload = { room: null };
      }
      if (created) payload.created = { room: created.room };
      return (await rpc('rooms_save', { payload })) === true;
    },
  };
}
