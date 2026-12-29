/** Cliente de `/api/artefactos/recarga_*` (contrato en docs/artefactos/RECARGAS.md). El cliente NUNCA envía importes: solo ids. */
import { api, api_error } from '../http';
import type { metodo_recarga, recarga_paquetes_respuesta, recarga_pedido, recibos_respuesta } from './types';
import { errores_recarga } from './textos';

export const get_recarga_paquetes = () => api.get<recarga_paquetes_respuesta>('/api/artefactos/recarga_paquetes');
export const crear_recarga = (paquete_id: string, metodo: metodo_recarga, idem_key: string, terminos: string) =>
  api.post<recarga_pedido>('/api/artefactos/recarga_crear', { paquete_id, metodo, idem_key, terminos });
export const get_recarga_estado = (ref: string) => api.get<recarga_pedido>(`/api/artefactos/recarga_estado?ref=${encodeURIComponent(ref)}`);
export const enviar_referencia_ves = (ref: string, referencia: string, fecha: string) =>
  api.post<recarga_pedido>('/api/artefactos/recarga_ves_referencia', { ref, referencia, fecha });
export const get_recibos = () => api.get<recibos_respuesta>('/api/artefactos/recarga_recibos');

/** Referencia opaca de retorno del checkout (`?recarga=<uuid>`); cualquier otra cosa se ignora. */
export function leer_retorno_recarga(search: string): string | null {
  const v = new URLSearchParams(search).get('recarga');
  return v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v.toLowerCase() : null;
}

/** Quita `recarga` de la URL (sin recargar): no queda en el historial ni en el `Referer` de lo que se abra después. */
export function limpiar_retorno_recarga(): void {
  if (typeof window === 'undefined') return;
  const u = new URL(window.location.href);
  if (!u.searchParams.has('recarga')) return;
  u.searchParams.delete('recarga');
  window.history.replaceState(null, '', `${u.pathname}${u.search}${u.hash}`);
}

export function mensaje_error_recarga(e: unknown): string {
  if (!(e instanceof api_error)) return errores_recarga.sin_conexion;
  if (e.status === 401) return errores_recarga.unauthenticated;
  if (e.code === 'rate_limited') return e.retry_after_s ? `${errores_recarga.rate_limited} Reintenta en ${Math.ceil(e.retry_after_s / 60)} min.` : errores_recarga.rate_limited;
  return errores_recarga[e.code] ?? errores_recarga.generico;
}

/** ¿La API dice que las recargas no están disponibles? (se oculta el carrito) */
export const recargas_no_disponibles = (e: unknown): boolean => e instanceof api_error && (e.code === 'recargas_no_disponibles' || e.status === 404 || e.status === 503);

/** Formato de dinero fijo y sin depender del idioma del navegador: «US$ 4,99», «Bs. 1.234,50». */
export function texto_dinero(minor: number, prefijo: 'US$' | 'Bs.'): string {
  const ent = Math.floor(minor / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${prefijo} ${ent},${String(minor % 100).padStart(2, '0')}`;
}

/** Intervalos del sondeo corto del estado tras volver del checkout (ajustables en pruebas). */
export const config_sondeo = { usd_ms: 3000, ves_ms: 15_000, max_intentos: 40 };

/** Salida a la página de pago alojada por la pasarela (navegación completa: ningún dato de pago toca este dominio). */
export const navegacion = {
  ir(url: string): void {
    window.location.assign(url);
  },
};
