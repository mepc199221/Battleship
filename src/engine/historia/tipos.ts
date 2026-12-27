/** Tipos y constantes del motor del modo historia (puro y determinista: sin DOM ni three.js). */

export type nivel_ruta = 1 | 2 | 3;
export type tipo_objeto = 'roca' | 'barco' | 'misil' | 'jefe';
export type carril = -1 | 0 | 1;

export interface EntradaRuta {
  semilla: number;
  nivel: 1 | 2 | 3;
  disparos: { t: number; x: number; y: number }[];
  carriles: { t: number; c: -1 | 0 | 1 }[];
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
}

/** Paso fijo de simulación. */
export const dt_s = 1 / 60;
/** Instante (ms enteros) del paso `i`: estrictamente creciente. */
export const tiempo_paso_ms = (i: number): number => Math.round((i * 1000) / 60);

export const recarga_ms = 350;
export const casco_inicial = 5;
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

/** Vida de un objeto según el nivel: vida base × 1 / 1,5 / 2 redondeada hacia arriba. */
export function vida_para(tipo: tipo_objeto, nivel: nivel_ruta): number {
  return Math.ceil(fichas[tipo].vida * multiplicador_vida[nivel]);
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

export interface ruta {
  semilla: number;
  nivel: nivel_ruta;
  duracion_ms: number;
  apariciones: aparicion[];
  /** Instantes de inicio de cada oleada (ms). */
  oleadas_ms: number[];
  jefe_ms: number;
}
