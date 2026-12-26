import { counts_for_ranking } from './results.js';
import type { match_result_record } from './types';

export interface player_stats {
  wins: number;
  losses: number;
  shots: number;
  hits: number;
  /** Porcentaje 0–100 con un decimal; 0 si no hay disparos. */
  accuracy: number;
}

export interface ranking_profile {
  id: string;
  nickname: string;
  general_seed: string;
}

export interface friendship_row {
  requester_id: string;
  addressee_id: string;
  status: 'pending' | 'accepted' | 'blocked';
}

/** Fila pública del ranking: sin correo ni identificadores de proveedor; `id` no se expone. */
export interface ranking_row {
  nickname: string;
  general_seed: string;
  wins: number;
  losses: number;
  accuracy: number;
  is_self: boolean;
}

/** 13 impactos en 40 disparos → 32,5. Sin disparos → 0 (sin dividir entre cero). */
export function compute_accuracy(hits: number, shots: number): number {
  if (!(shots > 0)) return 0;
  return Math.round((hits / shots) * 1000) / 10;
}

/** «32,5 %» (coma decimal, un decimal). */
export function format_accuracy(accuracy: number): string {
  return `${accuracy.toFixed(1).replace('.', ',')} %`;
}

export function compute_stats(records: readonly match_result_record[], user_id: string, min_total_shots?: number): player_stats {
  let wins = 0;
  let losses = 0;
  let shots = 0;
  let hits = 0;
  for (const r of records) {
    if (!counts_for_ranking(r, min_total_shots)) continue;
    if (r.winner_id === user_id) {
      wins++;
      shots += r.winner_shots;
      hits += r.winner_hits;
    } else if (r.loser_id === user_id) {
      losses++;
      shots += r.loser_shots;
      hits += r.loser_hits;
    }
  }
  return { wins, losses, shots, hits, accuracy: compute_accuracy(hits, shots) };
}

/** Ids del jugador y de sus amigos con amistad aceptada (en ambos sentidos); pendientes y bloqueados quedan fuera. */
export function friend_ids(viewer_id: string, friendships: readonly friendship_row[]): Set<string> {
  const ids = new Set<string>();
  for (const f of friendships) {
    if (f.status !== 'accepted') continue;
    if (f.requester_id === viewer_id) ids.add(f.addressee_id);
    else if (f.addressee_id === viewer_id) ids.add(f.requester_id);
  }
  ids.delete(viewer_id);
  return ids;
}

const fold = (s: string): string => s.toLowerCase();

/** Victorias ↓, precisión ↓, apodo alfabético (sin distinguir mayúsculas). */
export function compare_ranking(a: ranking_row, b: ranking_row): number {
  if (a.wins !== b.wins) return b.wins - a.wins;
  if (a.accuracy !== b.accuracy) return b.accuracy - a.accuracy;
  const x = fold(a.nickname);
  const y = fold(b.nickname);
  return x < y ? -1 : x > y ? 1 : 0;
}

export function build_ranking(
  viewer_id: string,
  profiles: readonly ranking_profile[],
  friendships: readonly friendship_row[],
  records: readonly match_result_record[],
  min_total_shots?: number,
): ranking_row[] {
  const included = friend_ids(viewer_id, friendships);
  included.add(viewer_id);
  return profiles
    .filter((p) => included.has(p.id))
    .map((p): ranking_row => {
      const s = compute_stats(records, p.id, min_total_shots);
      return { nickname: p.nickname, general_seed: p.general_seed, wins: s.wins, losses: s.losses, accuracy: s.accuracy, is_self: p.id === viewer_id };
    })
    .sort(compare_ranking);
}
