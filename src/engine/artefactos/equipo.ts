/** Límites del equipo de una ruta de historia (compartidos por servidor y cliente). */
import { item_por_id } from './catalogo.js';

export interface linea_equipo {
  item_id: string;
  qty: number;
}

/** ≤ 4 unidades en total y ≤ 2 de cada id (propuesta §3). */
export const max_equipo_total = 4;
export const max_equipo_por_id = 2;
/** Artículos de la Fase 1 que se llevan a una ruta de historia (lista que usa el selector de equipo de la Fase 1). */
export const equipables_historia: readonly string[] = ['reparacion', 'radio'];

/**
 * Fase 2: Escudo y poderes elementales. Se usan UNA vez por ruta (1 unidad de cada id) y, para que ningún cóctel rompa la curva
 * (ver docs/artefactos/BALANCE_FASE2.md), como máximo `max_poderes_ruta` de ellos distintos por ruta; el resto del equipo
 * (Reparación y Radio, ≤ 2 cada uno) sigue limitado por el total de 4 unidades.
 */
export const poderes_historia: readonly string[] = ['escudo', 'poder_fuego', 'poder_hielo', 'poder_rayo', 'poder_corrosion'];
export const max_poderes_ruta = 2;
/** Todo lo que acepta `inicio` (Fase 1 + Fase 2). */
export const equipables_historia_todos: readonly string[] = [...equipables_historia, ...poderes_historia];
/** Unidades máximas de un id en una ruta: 1 para Escudo y poderes, 2 para Reparación y Radio. */
export const max_por_item = (id: string): number => (poderes_historia.includes(id) ? 1 : max_equipo_por_id);

/** Id del catálogo → nombre corto del motor (`src/engine/historia`): `poder_fuego` → `fuego`, el resto igual. */
export const id_motor = (id: string): string => (id.startsWith('poder_') ? id.slice('poder_'.length) : id);

export type resultado_equipo = { ok: true; equipo: linea_equipo[] } | { ok: false };

/** Normaliza y valida el equipo declarado: ids únicos del catálogo de historia, enteros 1..2, total ≤ 4. No comprueba posesión. */
export function validar_equipo(crudo: unknown): resultado_equipo {
  if (crudo === undefined || crudo === null) return { ok: true, equipo: [] };
  if (!Array.isArray(crudo) || crudo.length > equipables_historia_todos.length) return { ok: false };
  const vistos = new Set<string>();
  const equipo: linea_equipo[] = [];
  let total = 0;
  let poderes = 0;
  for (const l of crudo) {
    if (typeof l !== 'object' || l === null || Array.isArray(l)) return { ok: false };
    const { item_id, qty, ...resto } = l as Record<string, unknown>;
    if (Object.keys(resto).length > 0) return { ok: false };
    if (typeof item_id !== 'string' || !equipables_historia_todos.includes(item_id) || vistos.has(item_id)) return { ok: false };
    const def = item_por_id(item_id);
    if (!def || !def.modes.includes('historia')) return { ok: false };
    if (!Number.isInteger(qty) || (qty as number) < 1 || (qty as number) > max_por_item(item_id)) return { ok: false };
    vistos.add(item_id);
    total += qty as number;
    if (poderes_historia.includes(item_id)) poderes++;
    equipo.push({ item_id, qty: qty as number });
  }
  if (total > max_equipo_total || poderes > max_poderes_ruta) return { ok: false };
  return { ok: true, equipo };
}
