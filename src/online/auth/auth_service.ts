import { api, api_error, set_access_token, type http_transport } from '../http';
import type { player_profile, session_tokens, stored_session } from './types';

/** Cliente de las rutas de autenticación. Se puede construir sobre cualquier `http_transport` (real o doble). */
export interface auth_service {
  register(usuario: string, clave: string, turnstile_token: string): Promise<session_tokens>;
  login(usuario: string, clave: string): Promise<session_tokens>;
  /** Devuelve la sesión nueva: el servidor revoca todas las anteriores al cambiar la clave. */
  change_password(clave_actual: string, clave_nueva: string): Promise<session_tokens | null>;
  logout_all(): Promise<void>;
  delete_account(usuario: string, clave_actual: string): Promise<void>;
  /** Perfil de la sesión actual. Ruta propuesta `GET /api/profile` (aún no está en CONTRATOS.md). */
  get_profile(): Promise<player_profile>;
}

export function create_auth_service(transport?: http_transport): auth_service {
  const post = <T>(path: string, body?: unknown): Promise<T> =>
    transport ? transport.request<T>('POST', path, body ?? {}) : api.post<T>(path, body);
  const get = <T>(path: string): Promise<T> => (transport ? transport.request<T>('GET', path) : api.get<T>(path));
  const del = <T>(path: string, body?: unknown): Promise<T> =>
    transport ? transport.request<T>('DELETE', path, body) : api.delete<T>(path, body);

  return {
    register: (usuario, clave, turnstile_token) => post('/api/auth/register', { usuario, clave, turnstile_token }),
    login: (usuario, clave) => post('/api/auth/login', { usuario, clave }),
    change_password: async (clave_actual, clave_nueva) => {
      const r = await post<{ access_token?: string; refresh_token?: string }>('/api/auth/change-password', { clave_actual, clave_nueva });
      return r?.access_token && r.refresh_token ? { access_token: r.access_token, refresh_token: r.refresh_token } : null;
    },
    logout_all: async () => {
      await post('/api/auth/logout-all');
    },
    delete_account: async (usuario, clave_actual) => {
      await del('/api/account', { usuario, clave_actual });
    },
    get_profile: async () => {
      try {
        return await get<player_profile>('/api/profile');
      } catch (error) {
        // `GET /api/profile` no existe en el backend real (CONTRATOS.md): el perfil sale de la tarjeta de amistades
        // (`GET /api/friends` → my_nickname, my_code). El general se deriva del usuario (no hay `POST /api/profile/general`).
        if (!(error instanceof api_error) || (error.status !== 404 && error.status !== 405)) throw error;
        const card = await get<{ my_code: string; my_nickname: string }>('/api/friends');
        return { usuario: card.my_nickname, friend_code: card.my_code, general_seed: card.my_nickname, gmail_enmascarado: null };
      }
    },
  };
}

export const session_storage_key = 'ba_online_session';

export function load_stored_session(storage: Storage | null = safe_storage()): stored_session | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(session_storage_key);
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<stored_session>;
    if (typeof data.access_token === 'string' && typeof data.refresh_token === 'string' && typeof data.usuario === 'string') {
      return { access_token: data.access_token, refresh_token: data.refresh_token, usuario: data.usuario };
    }
  } catch {
    /* almacenamiento corrupto: se ignora */
  }
  return null;
}

export function save_stored_session(session: stored_session, storage: Storage | null = safe_storage()): void {
  storage?.setItem(session_storage_key, JSON.stringify(session));
  set_access_token(session.access_token);
}

export function clear_stored_session(storage: Storage | null = safe_storage()): void {
  storage?.removeItem(session_storage_key);
  set_access_token(null);
}

function safe_storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}
