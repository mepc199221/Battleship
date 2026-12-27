/**
 * Campaña del modo historia (módulo puro, sin DOM): orden de los países, desbloqueo y puntos totales.
 * Lo usan el cliente y el servidor. Los países se identifican por `name_en` (el mismo formato que `country` en la API).
 */
import { country_catalog } from '../../data/country_catalog.js';

/** Países abiertos al empezar. */
export const paises_iniciales = 3;
/** Países nuevos que abre cada conquista. */
export const aperturas_por_conquista = 2;

/** Igual que `excluded` de `src/services/countries.ts` (que no se importa aquí por ser código de cliente). */
const excluidos = new Set(['Antarctica']);

let orden_cache: string[] | undefined;

/** Orden de campaña: atacables por nivel ascendente y luego por `name_es` (localeCompare 'es'). Devuelve una copia. */
export function orden_campana(): string[] {
  orden_cache ??= country_catalog
    .filter((c) => !excluidos.has(c.name_en))
    .sort((a, b) => a.level - b.level || a.name_es.localeCompare(b.name_es, 'es') || a.name_en.localeCompare(b.name_en, 'en'))
    .map((c) => c.name_en);
  return [...orden_cache];
}

/** Conquistados conocidos, sin duplicados y sin países que no están en la campaña. */
function conquistados_validos(conquistados: readonly string[]): Set<string> {
  const orden = new Set(orden_campana());
  return new Set(conquistados.filter((c) => orden.has(c)));
}

/** Cuántos países de cabeza del orden están abiertos con `n` conquistas. */
const tamano_abierto = (n: number): number => paises_iniciales + aperturas_por_conquista * n;

/** Desbloqueados = los primeros (3 + 2 × conquistados) del orden ∪ los ya conquistados, en orden de campaña. */
export function paises_desbloqueados(conquistados: readonly string[]): string[] {
  const hechos = conquistados_validos(conquistados);
  const abiertos = new Set(orden_campana().slice(0, tamano_abierto(hechos.size)));
  for (const c of hechos) abiertos.add(c);
  return orden_campana().filter((c) => abiertos.has(c));
}

export function esta_desbloqueado(pais: string, conquistados: readonly string[]): boolean {
  return paises_desbloqueados(conquistados).includes(pais);
}

/** Los países que abrirá la próxima conquista (hasta 2; vacío si ya está todo abierto). */
export function siguiente_a_desbloquear(conquistados: readonly string[]): string[] {
  const hechos = conquistados_validos(conquistados);
  const abiertos = new Set(paises_desbloqueados([...hechos]));
  const siguiente = new Set(orden_campana().slice(0, tamano_abierto(hechos.size + 1)));
  return orden_campana().filter((c) => siguiente.has(c) && !abiertos.has(c));
}

export interface progreso_pais {
  country: string;
  best_score: number;
  stars: number;
}

/** Puntos totales = suma de `best_score` de los países conquistados (una vez cada país; ignora desconocidos). */
export function puntos_totales(progreso: readonly progreso_pais[]): number {
  return resumir(progreso).puntos;
}

export function estrellas_totales(progreso: readonly progreso_pais[]): number {
  return resumir(progreso).estrellas;
}

function resumir(progreso: readonly progreso_pais[]): { puntos: number; estrellas: number } {
  const orden = new Set(orden_campana());
  const mejor = new Map<string, progreso_pais>();
  for (const p of progreso) {
    if (!orden.has(p.country)) continue;
    const previo = mejor.get(p.country);
    if (!previo || p.best_score > previo.best_score) mejor.set(p.country, p);
  }
  let puntos = 0;
  let estrellas = 0;
  for (const p of mejor.values()) {
    puntos += Math.max(0, Math.round(p.best_score));
    estrellas += Math.max(0, Math.round(p.stars));
  }
  return { puntos, estrellas };
}
