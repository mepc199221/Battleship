import type { ranking_row } from './types';

/** Rangos del récord: cada STARS_PER_RANK estrellas sube un galón. */
export const STARS_PER_RANK = 5;
export const RANK_NAMES = ['Grumete', 'Marinero', 'Alférez', 'Teniente', 'Capitán', 'Comodoro', 'Almirante'] as const;

export interface record_summary {
  /** 1 estrella por batalla ganada. */
  stars: number;
  wins: number;
  losses: number;
  /** Batallas libradas (ganadas + perdidas; los abandonos ya cuentan como derrota/victoria en el servidor). */
  total: number;
  /** 0-100 con un decimal. */
  win_pct: number;
  accuracy: number;
  /** Galones = índice de rango (0 = sin galones). */
  rank: number;
  rank_name: string;
  /** Estrellas dentro del rango actual (0 a STARS_PER_RANK-1; en el rango máximo se queda en 0). */
  stars_in_rank: number;
  /** Estrellas que faltan para el siguiente rango; null si ya es el máximo. */
  to_next: number | null;
}

const clean = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

/** Calcula el récord propio a partir de la fila `is_self` de `/api/ranking` (la que ya cuenta las reglas del servidor). */
export function compute_record(row: Pick<ranking_row, 'wins' | 'losses' | 'accuracy'> | null | undefined): record_summary {
  const wins = clean(row?.wins);
  const losses = clean(row?.losses);
  const total = wins + losses;
  const max_rank = RANK_NAMES.length - 1;
  const rank = Math.min(Math.floor(wins / STARS_PER_RANK), max_rank);
  const at_max = rank === max_rank;
  const acc = Number(row?.accuracy);
  return {
    stars: wins,
    wins,
    losses,
    total,
    win_pct: total === 0 ? 0 : Math.round((wins / total) * 1000) / 10,
    accuracy: Number.isFinite(acc) ? Math.min(100, Math.max(0, acc)) : 0,
    rank,
    rank_name: RANK_NAMES[rank],
    stars_in_rank: at_max ? 0 : wins % STARS_PER_RANK,
    to_next: at_max ? null : STARS_PER_RANK - (wins % STARS_PER_RANK),
  };
}

export const MIN_SHOTS_NOTE = 'No cuentan las partidas con menos de 5 disparos.';
