import { api, api_error } from '../http';
import type { add_result, friends_overview, invite_info } from './types';

/**
 * Rutas de amistades (a acordar con online-backend-BS-dev; el contrato solo define las RPC):
 *   GET  /api/friends                      → friends_overview
 *   POST /api/friends/request   { target } → { result: 'sent' | 'accepted' }   (target: código, apodo o código de enlace)
 *   POST /api/friends/respond   { id, accept }
 *   POST /api/friends/cancel    { id }
 *   POST /api/friends/remove    { user_id }
 *   POST /api/friends/block     { user_id }
 *   POST /api/friends/unblock   { user_id }
 *   GET  /api/friends/invite?code=<código>  → invite_info
 */

/** Códigos de error estables del servidor → mensaje en español. */
const messages: Record<string, string> = {
  self_request: 'No puedes agregarte a ti mismo',
  not_found: 'No encontramos a ese jugador',
  already_friends: 'Ya son amigos',
  already_pending: 'Ya hay una solicitud pendiente con esa persona',
  too_many_pending: 'Tienes demasiadas solicitudes pendientes',
  user_blocked: 'Bloqueaste a esa persona: desbloquéala para agregarla',
  request_not_found: 'Esa solicitud ya no existe',
  friendship_not_found: 'Esa amistad ya no existe',
  profile_required: 'Tu perfil aún no está listo. Cierra sesión y vuelve a entrar',
  invalid_request: 'La solicitud no es válida',
  // Antiguos: el backend los unificó en `request_not_found`; se conservan por compatibilidad.
  not_addressee: 'Solo quien recibió la solicitud puede responderla',
  not_requester: 'Solo quien la envió puede cancelarla',
  unauthenticated: 'Inicia sesión para continuar',
  rate_limited: 'Demasiados intentos. Espera un momento e inténtalo de nuevo',
};

export const generic_error = 'No pudimos completar la acción. Inténtalo de nuevo';
export const network_error = 'Sin conexión con el servidor. Revisa tu red e inténtalo de nuevo';

/** Convierte cualquier fallo en un mensaje claro en español, sin filtrar detalles internos. */
export function friend_error_message(error: unknown): string {
  if (error instanceof api_error) return messages[error.code] ?? generic_error;
  if (error instanceof TypeError) return network_error;
  return generic_error;
}

export function get_friends(): Promise<friends_overview> {
  return api.get<friends_overview>('/api/friends');
}

export async function send_friend_request(target: string): Promise<add_result> {
  const res = await api.post<{ result: add_result }>('/api/friends/request', { target: target.trim() });
  return res.result;
}

export const respond_request = (id: string, accept: boolean) => api.post<void>('/api/friends/respond', { id, accept });
export const cancel_request = (id: string) => api.post<void>('/api/friends/cancel', { id });
export const remove_friend = (user_id: string) => api.post<void>('/api/friends/remove', { user_id });
export const block_user = (user_id: string) => api.post<void>('/api/friends/block', { user_id });
export const unblock_user = (user_id: string) => api.post<void>('/api/friends/unblock', { user_id });
export const get_invite = (code: string) => api.get<invite_info>(`/api/friends/invite?code=${encodeURIComponent(code)}`);

const pending_key = 'bs_invite_code';

/** Código de invitación pendiente de un enlace abierto sin sesión (sobrevive al inicio de sesión). */
export const pending_invite = {
  save: (code: string) => sessionStorage.setItem(pending_key, code),
  read: () => sessionStorage.getItem(pending_key),
  clear: () => sessionStorage.removeItem(pending_key),
};

export function invite_link(code: string, origin = typeof location === 'undefined' ? '' : location.origin): string {
  return `${origin}/invitar/${encodeURIComponent(code)}`;
}

/** Extrae el código de `/invitar/<código>` de una ruta o URL; `null` si no es un enlace de invitación. */
export function parse_invite_path(path: string): string | null {
  const m = /\/invitar\/([^/?#\s]+)/.exec(path);
  return m ? decodeURIComponent(m[1]) : null;
}

/** Normaliza lo escrito en «Agregar amigo»: acepta código, apodo o un enlace de invitación pegado. */
export function normalize_target(raw: string): string {
  const text = raw.trim();
  return parse_invite_path(text) ?? text;
}
