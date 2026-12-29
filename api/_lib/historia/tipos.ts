/** Contratos del motor del modo historia y constantes de la ruta (sin dependencias). */
export type tipo_equipo = 'radio' | 'reparacion' | 'escudo' | 'fuego' | 'hielo' | 'rayo' | 'corrosion';
export interface uso_equipo {
  t: number;
  item?: tipo_equipo;
  x?: number;
  y?: number;
}
export interface EntradaRuta {
  semilla: number;
  nivel: 1 | 2 | 3;
  disparos: { t: number; x: number; y: number }[];
  carriles: { t: number; c: -1 | 0 | 1 }[];
  /** Usos de equipo (opcional; sin `item` = Radio). `x`,`y` solo en Rayo y Corrosión. */
  usos?: uso_equipo[];
  /** Equipo comprado y declarado al iniciar la ruta (lo lee el servidor de la base). */
  equipo?: Partial<Record<tipo_equipo, number>>;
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
  /** Recogidas y radios usados según la simulación (el cliente nunca los aporta). */
  recogidos?: { reparacion: number; radio: number };
  radios_usados?: number;
  reparaciones_usadas?: number;
  /** Escudo y poderes elementales aceptados por la simulación (ausentes en motores anteriores a la Fase 2). */
  escudos_usados?: number;
  poderes_usados?: { fuego: number; hielo: number; rayo: number; corrosion: number };
}
/** Premio y devolución de artefactos (puerto implementado en `artefactos/`); opcional: sin él, historia funciona como antes. */
export interface puerto_artefactos_historia {
  /** Calcula y cifra el premio de la partida y el saldo resultante (siempre devuelve el saldo actual). */
  preparar(user_id: string, d: { run_id: string; country: string; nivel: 1 | 2 | 3; estrellas: number; completada: boolean; estrellas_previas: number | null }): Promise<pago_historia>;
  /** Índice ciego de la partida (referencia de equipo e inventario: nunca el id en claro en la base). */
  ref_partida(user_id: string, run_id: string): string;
}
export interface pago_historia {
  version: number;
  saldo_cifrado: string;
  asientos: unknown[];
  ganados: number;
  tope_diario: boolean;
  balance: number;
}
export type simulador = (e: EntradaRuta) => ResultadoRuta;

/** Duración de la ruta por nivel (DISENO.md): 60/75/90 s. */
export function duracion_ruta_ms(nivel: 1 | 2 | 3): number {
  return (45 + 15 * nivel) * 1000;
}

/** Margen máximo sobre la duración de la ruta para cerrar una partida abierta: pasado esto, `fin` es `invalida`. */
export const margen_max_abierta_ms = 15 * 60 * 1000;

/** Duración real máxima de una partida abierta (ruta + 15 min). */
export function duracion_max_abierta_ms(nivel: 1 | 2 | 3): number {
  return duracion_ruta_ms(nivel) + margen_max_abierta_ms;
}

/** Lo lanza el almacén cuando `crear_run` choca con el índice único de partida en curso (23505). */
export class ConflictoRunEnCurso extends Error {
  constructor() {
    super('Ya hay una partida en curso.');
    this.name = 'ConflictoRunEnCurso';
  }
}

/** Lo lanza el almacén cuando el usuario del token ya no existe (clave foránea a auth.users, 23503). */
export class UsuarioInexistente extends Error {
  constructor() {
    super('Usuario inexistente.');
    this.name = 'UsuarioInexistente';
  }
}

/** Lo lanza el almacén cuando el equipo declarado no está en el inventario (o no cumple los límites en la base). */
export class EquipoNoPoseido extends Error {
  constructor() {
    super('Equipo no disponible.');
    this.name = 'EquipoNoPoseido';
  }
}
