/**
 * Endpoints de lectura de ranking e historial: envoltorios delgados sobre `api/_lib/ranking/`.
 * La identidad sale del JWT; el almacén solo entrega datos del jugador y de sus amigos aceptados.
 * Nunca se devuelven correos ni identificadores de proveedores de identidad.
 */
import { nota_partida } from '../../../src/engine/bitacora_partida.js';
import { ApiError } from '../errores.js';
import { crear_handler } from '../handler.js';
import { a_api_error, un_valor } from '../rooms/servicio.js';
import type { match_state } from '../rooms/types.js';
import { export_match } from './export.js';
import { decode_cursor, history_page_size, paginate_history } from './history.js';
import { build_ranking, type friendship_row, type ranking_profile } from './ranking.js';
import type { match_result_record } from './types.js';

export interface almacen_ranking {
  datos_ranking(user_id: string): Promise<{ profiles: ranking_profile[]; friendships: friendship_row[]; records: match_result_record[] }>;
  /** `limite` filas más recientes anteriores al cursor (o desde el principio si es null). */
  pagina_historial(user_id: string, antes: { finished_at: number; room_id: string } | null, limite: number): Promise<{ records: match_result_record[]; nicknames: Record<string, string> }>;
  /** `null` si la sala no terminó o el usuario no participó (indistinguibles). */
  datos_exportacion(room_id: string, user_id: string): Promise<{ state: match_state; record: match_result_record; nicknames: Record<string, string> } | null>;
}

export interface dependencias_ranking {
  almacen: almacen_ranking;
}

const regex_uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const precision = (hits: number, shots: number): number => (shots > 0 ? Math.round((hits / shots) * 1000) / 10 : 0);

export function crear_handlers_ranking(deps: dependencias_ranking) {
  return {
    /** GET /api/ranking → { rows: [{ user_id, nickname, general_seed, wins, losses, accuracy, is_self }] } */
    ranking: crear_handler({
      metodos: ['GET'],
      async ejecutar(ctx) {
        const d = await deps.almacen.datos_ranking(ctx.user_id);
        const por_apodo = new Map(d.profiles.map((p) => [p.nickname, p.id]));
        const rows = build_ranking(ctx.user_id, d.profiles, d.friendships, d.records).map((r) => ({ user_id: por_apodo.get(r.nickname) ?? '', ...r }));
        return { rows };
      },
    }),

    /** GET /api/matches?cursor= → { matches: [{ id, opponent_nickname, result, shots, hits, finished_at }], next_cursor } */
    matches: crear_handler({
      metodos: ['GET'],
      async ejecutar(ctx) {
        const crudo = un_valor(ctx.query.cursor);
        const cursor = typeof crudo === 'string' && crudo ? crudo : null;
        const antes = cursor ? decode_cursor(cursor) : null;
        if (cursor && !antes) throw new ApiError('invalid_cursor', 'El cursor de paginación no es válido.');
        const d = await deps.almacen.pagina_historial(ctx.user_id, antes, history_page_size + 1);
        const r = paginate_history(d.records, ctx.user_id, cursor, d.nicknames);
        if (!r.ok) throw a_api_error(r.error);
        return {
          matches: r.value.items.map((i) => ({
            id: i.room_id,
            opponent_id: i.opponent_id,
            opponent_nickname: i.opponent_nickname ?? 'rival',
            result: i.result,
            shots: i.own_shots,
            hits: i.own_hits,
            accuracy: precision(i.own_hits, i.own_shots),
            finished_at: new Date(i.finished_at).toISOString(),
          })),
          next_cursor: r.value.next_cursor,
        };
      },
    }),

    /** GET /api/matches/export?id= → { filename, markdown } (nota de bitácora; flota rival solo si la partida terminó). */
    exportar: crear_handler({
      metodos: ['GET'],
      async ejecutar(ctx) {
        const id = un_valor(ctx.query.id);
        // Un id mal formado y una partida ajena responden igual: no se revela qué partidas existen.
        const datos = typeof id === 'string' && regex_uuid.test(id) ? await deps.almacen.datos_exportacion(id.toLowerCase(), ctx.user_id) : null;
        if (!datos) throw new ApiError('not_in_match', 'No participaste en esa partida.');
        const r = export_match(datos.state, datos.record, ctx.user_id, datos.nicknames);
        if (!r.ok) throw a_api_error(r.error);
        return { filename: `partida-online-${datos.record.room_id}.md`, markdown: nota_partida(r.value) };
      },
    }),
  };
}

export type handlers_ranking = ReturnType<typeof crear_handlers_ranking>;
