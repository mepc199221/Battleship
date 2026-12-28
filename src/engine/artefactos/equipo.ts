/** Límites del equipo de una ruta de historia (compartidos por servidor y cliente). */
import { item_por_id } from './catalogo.js';

export interface linea_equipo {
  item_id: string;
  qty: number;
}

/** ≤ 4 unidades en total y ≤ 2 de cada id (propuesta §3). */
export const max_equipo_total = 4;
export const max_equipo_por_id = 2;
/** Artículos que se pueden llevar a una ruta de historia en la Fase 1. */
export const equipables_historia: readonly string[] = ['reparacion', 'radio'];

export type resultado_equipo = { ok: true; equipo: linea_equipo[] } | { ok: false };

/** Normaliza y valida el equipo declarado: ids únicos del catálogo de historia, enteros 1..2, total ≤ 4. No comprueba posesión. */
export function validar_equipo(crudo: unknown): resultado_equipo {
  if (crudo === undefined || crudo === null) return { ok: true, equipo: [] };
  if (!Array.isArray(crudo) || crudo.length > equipables_historia.length) return { ok: false };
  const vistos = new Set<string>();
  const equipo: linea_equipo[] = [];
  let total = 0;
  for (const l of crudo) {
    if (typeof l !== 'object' || l === null || Array.isArray(l)) return { ok: false };
    const { item_id, qty, ...resto } = l as Record<string, unknown>;
    if (Object.keys(resto).length > 0) return { ok: false };
    if (typeof item_id !== 'string' || !equipables_historia.includes(item_id) || vistos.has(item_id)) return { ok: false };
    const def = item_por_id(item_id);
    if (!def || !def.modes.includes('historia')) return { ok: false };
    if (!Number.isInteger(qty) || (qty as number) < 1 || (qty as number) > max_equipo_por_id) return { ok: false };
    vistos.add(item_id);
    total += qty as number;
    equipo.push({ item_id, qty: qty as number });
  }
  if (total > max_equipo_total) return { ok: false };
  return { ok: true, equipo };
}
