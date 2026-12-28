/**
 * Cifrado de lo sensible de artefactos sobre `api/_lib/cifrado/usuario.ts` (regla: docs/seguridad/REGLAS_DATOS_SENSIBLES.md).
 *  - `estado` del monedero (saldo y contadores diarios) → paquete AES-256-GCM por usuario, propósito `art.estado`.
 *  - importe y saldo posterior de cada asiento → propósito `art.libro`; detalle de compra → `art.compra`.
 *  - referencias (partida, país, día, clave de idempotencia) → índice ciego HMAC (`art.ref`, `art.idem`): nada en claro en la base.
 * Sin `CIFRADO_MAESTRA` falla cerrado con `config_error` genérico y no se escribe nada.
 */
import { ApiError } from '../errores.js';
import { cifrado_error, cifrar_para_usuario, descifrar_para_usuario, indice_ciego_usuario, seudonimo_usuario, type opciones_cifrado } from '../cifrado/usuario.js';

export interface estado_monedero {
  /** Saldo en Anclas. */
  s: number;
  /** Día UTC al que se refieren los contadores `g` y `r`. */
  d: string;
  /** Ganado ese día (sin bonificación). */
  g: number;
  /** Ganado ese día por repetición de rutas. */
  r: number;
  /** Racha de bonificación. */
  k: number;
  /** Último día reclamado. */
  u: string | null;
}

export const estado_vacio = (hoy: string): estado_monedero => ({ s: 0, d: hoy, g: 0, r: 0, k: 0, u: null });

export interface cripto_artefactos {
  sellar_estado(user_id: string, e: estado_monedero): string;
  abrir_estado(user_id: string, paquete: string): estado_monedero;
  sellar_importe(user_id: string, valor: number): string;
  abrir_importe(user_id: string, paquete: string): number;
  sellar_detalle(user_id: string, datos: unknown): string;
  abrir_detalle<T = unknown>(user_id: string, paquete: string): T;
  indice_ref(user_id: string, valor: string): string;
  indice_idem(user_id: string, valor: string): string;
  /** Seudónimo para registros y telemetría (nunca el id real). */
  traza(user_id: string): string;
}

/** Cualquier fallo del módulo de cifrado se reduce a un error genérico (sin datos). */
function cerrado<T>(f: () => T): T {
  try {
    return f();
  } catch (e) {
    if (e instanceof cifrado_error) throw new ApiError('config_error', 'Servicio no disponible.', 500);
    throw e;
  }
}

export function crear_cripto(opciones?: opciones_cifrado): cripto_artefactos {
  return {
    sellar_estado: (u, e) => cerrado(() => cifrar_para_usuario(u, 'art.estado', e, opciones)),
    abrir_estado: (u, p) => cerrado(() => descifrar_para_usuario<estado_monedero>(u, 'art.estado', p, opciones)),
    sellar_importe: (u, v) => cerrado(() => cifrar_para_usuario(u, 'art.libro', v, opciones)),
    abrir_importe: (u, p) => cerrado(() => descifrar_para_usuario<number>(u, 'art.libro', p, opciones)),
    sellar_detalle: (u, d) => cerrado(() => cifrar_para_usuario(u, 'art.compra', d, opciones)),
    abrir_detalle: <T>(u: string, p: string) => cerrado(() => descifrar_para_usuario<T>(u, 'art.compra', p, opciones)),
    indice_ref: (u, v) => cerrado(() => indice_ciego_usuario(u, 'art.ref', v, opciones)),
    indice_idem: (u, v) => cerrado(() => indice_ciego_usuario(u, 'art.idem', v, opciones)),
    traza: (u) => cerrado(() => seudonimo_usuario(u, 'art.traza', opciones)),
  };
}
