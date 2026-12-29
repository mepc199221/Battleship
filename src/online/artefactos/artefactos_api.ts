/** Cliente de `/api/artefactos/<acción>` (contrato en docs/artefactos/CONTRATO.md). Sirve igual con el simulado y con la API real. */
import { api, api_error } from '../http';
import type {
  bonificacion_respuesta, catalogo_respuesta, comprar_respuesta, equipar_respuesta, historial_respuesta,
  inventario_respuesta, partidas_respuesta, ranura, saldo_respuesta,
} from './types';
import { errores } from './textos';

export const get_catalogo = () => api.get<catalogo_respuesta>('/api/artefactos/catalogo');
export const get_inventario = () => api.get<inventario_respuesta>('/api/artefactos/inventario');
export const get_saldo = () => api.get<saldo_respuesta>('/api/artefactos/saldo');
export const get_historial = (cursor?: string | null) =>
  api.get<historial_respuesta>(cursor ? `/api/artefactos/historial?cursor=${encodeURIComponent(cursor)}` : '/api/artefactos/historial');

export const get_partidas = (cursor?: string | null) =>
  api.get<partidas_respuesta>(cursor ? `/api/artefactos/partidas?cursor=${encodeURIComponent(cursor)}` : '/api/artefactos/partidas');

export const comprar = (item_id: string, qty: number, idem_key: string) =>
  api.post<comprar_respuesta>('/api/artefactos/comprar', { item_id, qty, idem_key });
export const equipar = (slot: ranura, item_id: string | null) => api.post<equipar_respuesta>('/api/artefactos/equipar', { slot, item_id });
export const reclamar_bonificacion = () => api.post<bonificacion_respuesta>('/api/artefactos/bonificacion');

/** Clave de idempotencia: una por intento de compra (UUID generado en el navegador). */
export function nueva_idem_key(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const hex = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  return `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`;
}

export type tipo_fallo = 'sesion' | 'red' | 'servidor';

/** ¿Es un fallo de red (sin respuesta)? Reintentar con la misma `idem_key` es seguro. */
export const es_fallo_de_red = (e: unknown): boolean => !(e instanceof api_error);

export function clasificar_fallo(e: unknown): tipo_fallo {
  if (e instanceof api_error) return e.status === 401 || e.code === 'unauthenticated' || e.code === 'unauthorized' ? 'sesion' : 'servidor';
  return 'red';
}

/** Mensaje en español por código de error; sin datos internos. */
export function mensaje_error(e: unknown): string {
  if (!(e instanceof api_error)) return errores.sin_conexion;
  if (e.status === 401) return errores.unauthenticated;
  if (e.code === 'rate_limited' && e.retry_after_s) return `${errores.rate_limited} Reintenta en ${e.retry_after_s} s.`;
  return errores[e.code] ?? errores.generico;
}
