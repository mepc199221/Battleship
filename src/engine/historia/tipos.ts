/** Tipos y constantes del motor del modo historia (puro y determinista: sin DOM ni three.js). */
import type { tipo_poder } from '../artefactos/elementos.js';

export type nivel_ruta = 1 | 2 | 3;
export type tipo_objeto = 'roca' | 'barco' | 'misil' | 'jefe';
export type carril = -1 | 0 | 1;

export interface EntradaRuta {
  semilla: number;
  nivel: 1 | 2 | 3;
  disparos: { t: number; x: number; y: number }[];
  carriles: { t: number; c: -1 | 0 | 1 }[];
  /**
   * Usos de equipo (opcional; por defecto ninguno). Sin `item` = Radio. Un uso imposible (sin existencias, en enfriamiento,
   * sin objetivo...) no hace nada y el servidor lo trata como trampa. `x`,`y` solo se leen en Rayo y Corrosión.
   */
  usos?: uso_ruta[];
  /** Consumibles COMPRADOS y llevados a la ruta (los declara el servidor desde la base, nunca el cliente). */
  equipo?: equipo_ruta;
}

export type tipo_consumible = 'radio' | 'reparacion';
/** Todo lo que se puede llevar equipado a una ruta (nombres cortos del motor; en el catálogo: `poder_fuego`, `poder_hielo`...). */
export type tipo_equipo = tipo_consumible | 'escudo' | tipo_poder;
export const tipos_equipo: readonly tipo_equipo[] = ['radio', 'reparacion', 'escudo', 'fuego', 'hielo', 'rayo', 'corrosion'];
export interface uso_ruta {
  t: number;
  item?: tipo_equipo;
  /** Cursor en coordenadas normalizadas (solo Rayo y Corrosión). */
  x?: number;
  y?: number;
}
export interface equipo_ruta {
  radio?: number;
  reparacion?: number;
  /** Escudo y poderes elementales: 1 unidad por ruta como máximo (el motor recorta cualquier cifra mayor). */
  escudo?: number;
  fuego?: number;
  hielo?: number;
  rayo?: number;
  corrosion?: number;
}

export interface ResultadoRuta {
  completada: boolean;
  derrota: boolean;
  puntos: number;
  casco: number;
  disparos: number;
  aciertos: number;
  duracion_ms: number;
  estrellas: 0 | 1 | 2 | 3;
  /** Cajas recogidas (el carril del barco coincidía al llegar), con independencia de que el tope impidiera aprovecharlas. */
  recogidos: { reparacion: number; radio: number };
  /** Usos del Radio que la simulación aceptó. */
  radios_usados: number;
  /** Usos de Reparación (equipada) que la simulación aceptó. */
  reparaciones_usadas: number;
  /** Usos de Escudo y poderes elementales que la simulación aceptó (0 sin ese equipo). */
  escudos_usados: number;
  poderes_usados: Record<tipo_poder, number>;
  /** Impactos al casco que el Escudo absorbió. */
  impactos_absorbidos: number;
}

/** Paso fijo de simulación. */
export const dt_s = 1 / 60;
/** Instante (ms enteros) del paso `i`: estrictamente creciente. */
export const tiempo_paso_ms = (i: number): number => Math.round((i * 1000) / 60);

export const recarga_ms = 350;
export const casco_inicial = 5;
export const casco_max = 5;
export const duracion_ruta_s: Record<nivel_ruta, number> = { 1: 60, 2: 75, 3: 90 };
export const multiplicador_vida: Record<nivel_ruta, number> = { 1: 1, 2: 1.5, 3: 2 };
/** Segundos antes del final de la ruta en los que aparece el jefe. */
export const jefe_antes_fin_s = 20;
/** Tiempo extra tras el final de la ruta para acabar con el jefe; pasado, derrota. */
export const prorroga_jefe_s = 25;

export interface ficha_tipo {
  vida: number;
  /** Velocidad de acercamiento (unidades de profundidad por segundo; 1 = horizonte, 0 = el barco). */
  velocidad: number;
  puntos: number;
  /** Factor del radio de impacto en pantalla. */
  radio: number;
}

export const fichas: Record<tipo_objeto, ficha_tipo> = {
  roca: { vida: 4, velocidad: 0.06, puntos: 10, radio: 0.95 },
  barco: { vida: 3, velocidad: 0.1, puntos: 20, radio: 1.15 },
  misil: { vida: 1, velocidad: 0.3, puntos: 15, radio: 0.85 },
  jefe: { vida: 20, velocidad: 0.12, puntos: 150, radio: 2.3 },
};

/** Compensación del nivel 3 por las recompensas (ver DISENO.md, «Recompensas»). */
export const vida_extra_nivel3 = 1.05;

/** Vida de un objeto según el nivel: vida base × 1 / 1,5 / 2 redondeada hacia arriba. */
export function vida_para(tipo: tipo_objeto, nivel: nivel_ruta): number {
  // Nivel 3 con recompensas: +5 % extra de vida (rocas, barcos y jefe; el misil se mantiene en 2 para no cambiar su carácter).
  const extra = nivel === 3 && tipo !== 'misil' ? vida_extra_nivel3 : 1;
  return Math.ceil(fichas[tipo].vida * multiplicador_vida[nivel] * extra);
}

export interface aparicion {
  id: number;
  t_ms: number;
  tipo: Exclude<tipo_objeto, 'jefe'>;
  carril: carril;
  /** Fase del vaivén lateral de los barcos pequeños. */
  fase: number;
  oleada: number;
}

/** Recompensas recogibles («cajas»): viajan por los carriles como los obstáculos pero no se pueden disparar. */
export type tipo_caja = 'reparacion' | 'radio';
export const cajas_por_nivel: Record<nivel_ruta, { reparacion: number; radio: number }> = {
  1: { reparacion: 0, radio: 0 },
  2: { reparacion: 1, radio: 1 },
  3: { reparacion: 2, radio: 2 },
};
/** Velocidad de acercamiento de las cajas (fija, sin multiplicador de nivel): tardan 10 s del horizonte al barco. */
export const caja_velocidad = 0.1;
/** Segundos que tarda una caja en llegar al barco. */
export const caja_viaje_ms = 10000;
/** Separación mínima entre cajas (aparición y llegada). */
export const caja_separacion_ms = 12000;
/** Ninguna caja aparece antes de este instante. */
export const caja_inicio_ms = 6000;
/** Ninguna caja llega al barco en los últimos 25 s de la ruta (el jefe aparece a los 20 s). */
export const caja_cierre_ms = 25000;
/** Bodega del Radio. */
export const bodega_max = 2;
export const radio_misiles = 4;
export const radio_dano = 2;
export const radio_enfriamiento_ms = 1500;
/** Reparación (botiquín) comprada y equipada: +2 de casco (tope `casco_max`), enfriamiento propio. */
export const reparacion_casco = 2;
export const reparacion_enfriamiento_ms = 3000;

export interface caja_ruta {
  id: number;
  t_ms: number;
  tipo: tipo_caja;
  carril: carril;
}

export interface ruta {
  semilla: number;
  nivel: nivel_ruta;
  duracion_ms: number;
  apariciones: aparicion[];
  /** Recompensas (vacío en el nivel 1). Sub-generador independiente del de los obstáculos. */
  cajas: caja_ruta[];
  /** Instantes de inicio de cada oleada (ms). */
  oleadas_ms: number[];
  jefe_ms: number;
}
