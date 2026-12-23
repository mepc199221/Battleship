import { api, api_error } from '../http';
import type { match_export, match_item, matches_response, ranking_response, ranking_row } from './types';

const messages: Record<string, string> = {
  unauthenticated: 'Inicia sesión para ver esta pantalla',
  not_in_match: 'Solo puedes exportar partidas en las que participaste',
};

export function ranking_error_message(error: unknown): string {
  if (error instanceof api_error) return messages[error.code] ?? 'No pudimos cargar los datos. Inténtalo de nuevo';
  if (error instanceof TypeError) return 'Sin conexión con el servidor. Revisa tu red e inténtalo de nuevo';
  return 'No pudimos cargar los datos. Inténtalo de nuevo';
}

/** Fila del ranking real (`api/_lib/ranking/ranking.ts`): no expone `id`, así que el apodo hace de clave. */
type wire_ranking_row = Omit<ranking_row, 'user_id'> & { user_id?: string };

/** Elemento del historial real (`api/_lib/ranking/history.ts`): `room_id`, `own_shots`, `own_hits`, `finished_at` en ms. */
interface wire_history_item {
  room_id: string;
  opponent_nickname: string | null;
  result: 'win' | 'loss';
  own_shots: number;
  own_hits: number;
  finished_at: number | string;
}

export async function get_ranking(): Promise<ranking_response> {
  const res = await api.get<{ rows: wire_ranking_row[] }>('/api/ranking');
  return { rows: res.rows.map((r) => ({ ...r, user_id: r.user_id ?? r.nickname })) };
}

export async function get_matches(cursor?: string | null): Promise<matches_response> {
  const res = await api.get<{ matches?: match_item[]; items?: wire_history_item[]; next_cursor: string | null }>(
    cursor ? `/api/matches?cursor=${encodeURIComponent(cursor)}` : '/api/matches',
  );
  if (res.matches) return { matches: res.matches, next_cursor: res.next_cursor };
  const matches = (res.items ?? []).map<match_item>((i) => ({
    id: i.room_id,
    opponent_nickname: i.opponent_nickname ?? 'Jugador',
    result: i.result,
    shots: i.own_shots,
    hits: i.own_hits,
    finished_at: typeof i.finished_at === 'number' ? new Date(i.finished_at).toISOString() : i.finished_at,
  }));
  return { matches, next_cursor: res.next_cursor };
}

export const export_match = (id: string) => api.get<match_export>(`/api/matches/export?id=${encodeURIComponent(id)}`);

/** Descarga un texto como archivo desde el navegador. */
export function download_text(filename: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
