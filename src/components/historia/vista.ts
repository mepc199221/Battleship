import type { evento_sim, Simulacion } from '../../engine/historia';

/** Contrato común de las vistas (3D y 2D de respaldo): la lógica de juego no depende de cómo se dibuja. */
export interface vista_historia {
  /** Sincroniza con la simulación y dibuja un cuadro. `dt` en segundos reales. */
  actualizar(sim: Simulacion, dt: number): void;
  /** Efectos de los eventos del último paso de simulación. */
  efectos(eventos: evento_sim[]): void;
  /** ¿Hay un objeto bajo las coordenadas normalizadas? (para el cursor de mira). */
  sobre_objeto(x: number, y: number): boolean;
  redimensionar(): void;
  dispose(): void;
}

export interface opciones_vista {
  reducido: boolean;
}
