import { api, api_error } from '../http';
import type { match_export, matches_response, ranking_response } from './types';

const messages: Record<string, string> = {
  unauthenticated: 'Inicia sesión para ver esta pantalla',
  not_in_match: 'Solo puedes exportar partidas en las que participaste',
};

export function ranking_error_message(error: unknown): string {
  if (error instanceof api_error) return messages[error.code] ?? 'No pudimos cargar los datos. Inténtalo de nuevo';
  if (error instanceof TypeError) return 'Sin conexión con el servidor. Revisa tu red e inténtalo de nuevo';
  return 'No pudimos cargar los datos. Inténtalo de nuevo';
}

/** Formas reales (CONTRATOS.md): `GET /api/ranking` → `{ rows }` y `GET /api/matches` → `{ matches, next_cursor }`. */
export const get_ranking = () => api.get<ranking_response>('/api/ranking');

export const get_matches = (cursor?: string | null) =>
  api.get<matches_response>(cursor ? `/api/matches?cursor=${encodeURIComponent(cursor)}` : '/api/matches');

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
