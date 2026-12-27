/** Adaptador del puerto `almacen_ranking` sobre las funciones SQL de `0007_ranking.sql`. */
import type { match_state } from '../rooms/types.js';
import type { almacen_ranking } from './servicio.js';
import type { match_result_record } from './types.js';

export type rpc_ranking = (funcion: 'ranking_datos' | 'matches_page' | 'match_export_data', args: Record<string, unknown>) => Promise<unknown>;

export function almacen_ranking_por_rpc(rpc: rpc_ranking): almacen_ranking {
  return {
    async datos_ranking(user_id) {
      const r = (await rpc('ranking_datos', { p_user: user_id })) as Awaited<ReturnType<almacen_ranking['datos_ranking']>>;
      return { profiles: r.profiles ?? [], friendships: r.friendships ?? [], records: r.records ?? [] };
    },
    async pagina_historial(user_id, antes, limite) {
      const r = (await rpc('matches_page', {
        p_user: user_id,
        p_before_ms: antes?.finished_at ?? null,
        p_before_room: antes?.room_id ?? null,
        p_limit: limite,
      })) as { records: match_result_record[]; nicknames: Record<string, string> };
      return { records: r.records ?? [], nicknames: r.nicknames ?? {} };
    },
    async datos_exportacion(room_id, user_id) {
      const r = (await rpc('match_export_data', { p_room: room_id, p_user: user_id })) as {
        state: { room: match_state['room']; boards: match_state['boards']; shots: match_state['shots'] };
        record: match_result_record;
        nicknames: Record<string, string>;
      } | null;
      if (!r) return null;
      return { state: { room: r.state.room, boards: r.state.boards ?? {}, shots: r.state.shots ?? [] }, record: r.record, nicknames: r.nicknames ?? {} };
    },
  };
}
