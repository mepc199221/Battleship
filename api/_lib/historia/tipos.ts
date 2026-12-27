/** Contratos del motor del modo historia y constantes de la ruta (sin dependencias). */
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
export type simulador = (e: EntradaRuta) => ResultadoRuta;

/** Duración de la ruta por nivel (DISENO.md): 60/75/90 s. */
export function duracion_ruta_ms(nivel: 1 | 2 | 3): number {
  return (45 + 15 * nivel) * 1000;
}
