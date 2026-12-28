import type { evento_sim, Simulacion } from '../../engine/historia';

/** Contrato común de las vistas (3D y 2D de respaldo): la lógica de juego no depende de cómo se dibuja. */
export interface vista_historia {
  /** Sincroniza con la simulación y dibuja un cuadro. `dt` en segundos reales. */
  actualizar(sim: Simulacion, dt: number): void;
  /**
   * Efectos de los eventos del último paso de simulación. `x_barco` es la posición lateral actual del barco
   * (carril o transición entre carriles): el disparo nace en su cañón, no en un punto fijo.
   */
  efectos(eventos: evento_sim[], x_barco?: number): void;
  /** Solo diagnóstico: origen y destino (coordenadas normalizadas de pantalla) del último disparo dibujado. */
  ultimo_disparo?(): disparo_dibujado | null;
  /** Solo diagnóstico: los 4 misiles de la última ráfaga del Radio (origen en el cañón, destino en cada impacto). */
  ultima_rafaga?(): rafaga_dibujada | null;
  /** ¿Hay un objeto bajo las coordenadas normalizadas? (para el cursor de mira). */
  sobre_objeto(x: number, y: number): boolean;
  redimensionar(): void;
  /** Calidad reducida (menos partículas y resolución, sin adornos): solo cambia el dibujo, nunca la simulación. */
  calidad_reducida?(): void;
  /** Solo diagnóstico (pruebas y mediciones): recursos vivos de la escena. */
  estadisticas?(): estadisticas_vista;
  dispose(): void;
}

export interface disparo_dibujado {
  origen: { x: number; y: number };
  destino: { x: number; y: number };
}

export interface rafaga_dibujada {
  misiles: disparo_dibujado[];
}

export interface estadisticas_vista {
  /** Objetos (nodos) en la escena de three.js. */
  objetos: number;
  /** Geometrías y materiales distintos alcanzables desde la escena. */
  geometrias_escena: number;
  materiales_escena: number;
  /** Contadores del renderer (recursos subidos a la GPU). */
  geometrias_gpu: number;
  texturas_gpu: number;
  programas_gpu: number;
  /** Llamadas de dibujo y triángulos del último cuadro. */
  llamadas: number;
  triangulos: number;
  pixel_ratio: number;
}

/** Resultado del último `dispose()` (solo fuera de producción): lo que quedó sin liberar. */
export interface fugas_vista {
  geometrias_sin_liberar: number;
  materiales_sin_liberar: number;
  geometrias_gpu: number;
  texturas_gpu: number;
  programas_gpu: number;
  objetos_escena: number;
}

export interface opciones_vista {
  reducido: boolean;
}
