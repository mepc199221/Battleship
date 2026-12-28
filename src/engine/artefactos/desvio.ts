/**
 * Desvío de misil (Fase 3): motor PURO compartido por el servidor (salas «artefactos») y el modo contra la computadora
 * (práctica). No conoce red, base de datos ni reloj: el generador aleatorio se inyecta (pruebas deterministas).
 *
 * Semántica exacta (openspec artefactos-marketplace, design.md §7):
 *  1. Sin cargas, o la casilla apuntada no es de buque, o ya fue disparada por el tirador → resolución normal
 *     (un disparo repetido NO gasta carga y sigue siendo un error del llamador).
 *  2. Candidatas = casillas que NO son de buque del defensor, que el tirador NO ha disparado (incluidas las de la
 *     ráfaga en curso) y distintas de la apuntada. Sin candidatas → resolución normal.
 *  3. La casilla de caída se elige UNIFORMEMENTE entre las candidatas. Resultado: agua, `desviado`, una carga menos.
 *  4. La casilla apuntada NO se marca como disparada (si se marcara, el buque no podría hundirse).
 *
 * Seguridad de la información: la casilla de caída es siempre agua y nunca es una casilla ya conocida por el tirador, así que
 * revela exactamente lo que revelaría un disparo fallado normal. El único dato extra es el bit «la apuntada estaba ocupada»
 * (aceptado y compensado: el artículo se declara a ambos antes de empezar y tiene 2 cargas). No se expone ninguna casilla de buque.
 */
import { column_letters } from '../types.js';
import type { rng } from '../rng.js';

export const id_desvio = 'desvio';
/** Cargas por artículo declarado (una por disparo desviado). */
export const cargas_desvio = 2;

/** Artículos de partida admitidos hoy en salas «artefactos» (kind «defensivo», modo online). */
export const articulos_de_sala: readonly string[] = [id_desvio];

/** Las 100 casillas «A1»..«J10» en orden canónico (columna y luego fila), base de la elección determinista. */
export const casillas_del_tablero: readonly string[] = column_letters.flatMap((c) => Array.from({ length: 10 }, (_, f) => `${c}${f + 1}`));

export interface entrada_desvio {
  /** Casilla que el tirador apuntó («B4»). */
  apuntada: string;
  /** TODAS las casillas de buque del defensor (golpeadas o no). Solo se usa dentro de esta función. */
  casillas_buque: Iterable<string>;
  /** Casillas ya disparadas por este tirador contra este defensor, incluidas las de la ráfaga en curso. */
  casillas_disparadas: Iterable<string>;
  cargas: number;
  rng: rng;
}

export type resultado_desvio =
  | { desviado: false }
  | {
      desviado: true;
      /** Casilla donde cae el misil (agua). */
      cae_en: string;
      /** Cargas que quedan tras este desvío. */
      cargas: number;
      /** Tamaño del conjunto de candidatas (auditoría; no sale del servidor). */
      candidatas: number;
    };

export function resolver_desvio(e: entrada_desvio): resultado_desvio {
  if (!Number.isInteger(e.cargas) || e.cargas <= 0) return { desviado: false };
  const buque = new Set(e.casillas_buque);
  const disparadas = new Set(e.casillas_disparadas);
  if (!buque.has(e.apuntada) || disparadas.has(e.apuntada)) return { desviado: false };
  const candidatas = casillas_del_tablero.filter((c) => !buque.has(c) && !disparadas.has(c) && c !== e.apuntada);
  if (candidatas.length === 0) return { desviado: false };
  const cae_en = candidatas[e.rng.next_int(candidatas.length)];
  return { desviado: true, cae_en, cargas: e.cargas - 1, candidatas: candidatas.length };
}
