import { fail, ok, type result } from '../errors.js';
import type { match_result_record } from './types';

export const history_page_size = 20;

export interface history_item {
  room_id: string;
  opponent_id: string;
  opponent_nickname: string | null;
  result: 'win' | 'loss';
  own_shots: number;
  own_hits: number;
  finished_at: number;
}

export interface history_page {
  items: history_item[];
  /** Cursor opaco para pedir la página siguiente; null si no hay más. */
  next_cursor: string | null;
}

export function encode_cursor(r: Pick<match_result_record, 'finished_at' | 'room_id'>): string {
  return Buffer.from(`${r.finished_at}|${r.room_id}`, 'utf8').toString('base64url');
}

export function decode_cursor(cursor: string): { finished_at: number; room_id: string } | null {
  const text = Buffer.from(cursor, 'base64url').toString('utf8');
  const i = text.indexOf('|');
  if (i < 1) return null;
  const finished_at = Number(text.slice(0, i));
  const room_id = text.slice(i + 1);
  return Number.isFinite(finished_at) && room_id ? { finished_at, room_id } : null;
}

/** De más reciente a más antiguo; desempate por id de sala (descendente) para que el cursor sea estable. */
const newer_first = (a: match_result_record, b: match_result_record): number =>
  b.finished_at - a.finished_at || (a.room_id < b.room_id ? 1 : a.room_id > b.room_id ? -1 : 0);

/** Historial propio paginado por cursor: nunca devuelve partidas en las que el usuario no participó. */
export function paginate_history(
  records: readonly match_result_record[],
  user_id: string,
  cursor: string | null | undefined,
  nicknames: Readonly<Record<string, string>> = {},
  page_size = history_page_size,
): result<history_page> {
  let own = records.filter((r) => r.winner_id === user_id || r.loser_id === user_id).sort(newer_first);
  if (cursor) {
    const c = decode_cursor(cursor);
    if (!c) return fail('invalid_cursor');
    own = own.filter((r) => newer_first(r, { room_id: c.room_id, finished_at: c.finished_at } as match_result_record) > 0);
  }
  const page = own.slice(0, page_size);
  const items = page.map((r): history_item => {
    const won = r.winner_id === user_id;
    const opponent_id = won ? r.loser_id : r.winner_id;
    return {
      room_id: r.room_id,
      opponent_id,
      opponent_nickname: nicknames[opponent_id] ?? null,
      result: won ? 'win' : 'loss',
      own_shots: won ? r.winner_shots : r.loser_shots,
      own_hits: won ? r.winner_hits : r.loser_hits,
      finished_at: r.finished_at,
    };
  });
  return ok({ items, next_cursor: own.length > page_size ? encode_cursor(page[page.length - 1]) : null });
}
