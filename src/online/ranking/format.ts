import type { ranking_row } from './types';

/** Porcentaje con un decimal y coma: 32,5 %; 0,0 % sin disparos o con valores inválidos. */
export function format_percent(value: number): string {
  const v = Number.isFinite(value) && value > 0 ? value : 0;
  return `${v.toFixed(1).replace('.', ',')} %`;
}

/** Precisión a partir de impactos y disparos (sin división entre cero). */
export function accuracy_of(hits: number, shots: number): number {
  return shots > 0 ? (hits / shots) * 100 : 0;
}

/** Orden de la spec: victorias ↓, precisión ↓, apodo alfabético. */
export function sort_ranking(rows: readonly ranking_row[]): ranking_row[] {
  return [...rows].sort(
    (a, b) => b.wins - a.wins || b.accuracy - a.accuracy || a.nickname.localeCompare(b.nickname, 'es'),
  );
}

/** Nivel de general según victorias, solo decorativo. */
export function level_for(wins: number): 1 | 2 | 3 {
  return wins >= 10 ? 3 : wins >= 3 ? 2 : 1;
}

export function format_date(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
