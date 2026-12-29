import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api_error, set_access_token, type http_transport } from '../http';
import { clear_stored_session, create_auth_service, load_stored_session, save_stored_session, type auth_service } from './auth_service';
import { error_message, retry_seconds, type auth_context } from './errors';
import type { player_profile, session_status } from './types';
import { normalize_usuario } from './validation';
import { evento_sesion_caducada } from './renovar';

export type action_result = { ok: true } | { ok: false; message: string; retry_in: number | null };

export interface auth_session {
  status: session_status;
  usuario: string | null;
  profile: player_profile | null;
  /** `true` si el perfil no pudo cargarse del servidor y se muestran datos mínimos. */
  profile_incomplete: boolean;
  /** `true` si la sesión caducó y no se pudo renovar (hay que iniciar sesión de nuevo). */
  sesion_caducada: boolean;
  sign_in(usuario: string, clave: string): Promise<action_result>;
  sign_up(usuario: string, clave: string): Promise<action_result>;
  sign_out(): void;
  sign_out_everywhere(): Promise<action_result>;
  change_password(clave_actual: string, clave_nueva: string): Promise<action_result>;
  delete_account(usuario: string, clave_actual: string): Promise<action_result>;
}

const session_context = createContext<auth_session | null>(null);

interface auth_provider_props {
  children: ReactNode;
  /** Transporte de la API: por defecto el cliente HTTP real; en desarrollo y pruebas, `mock_auth_api`. */
  transport?: http_transport;
  /** Token del widget anti-bots (Turnstile). Mientras no exista el widget se envía un valor de marcador. */
  turnstile_token?: string;
}

export function AuthProvider({ children, transport, turnstile_token = 'pendiente' }: auth_provider_props) {
  const service = useMemo<auth_service>(() => create_auth_service(transport), [transport]);
  const [status, set_status] = useState<session_status>(() => (load_stored_session() ? 'cargando' : 'anonimo'));
  const [profile, set_profile] = useState<player_profile | null>(null);
  const [profile_incomplete, set_incomplete] = useState(false);
  const [sesion_caducada, set_sesion_caducada] = useState(false);
  const alive = useRef(true);

  // La renovación del cliente HTTP falló sin remedio: se vuelve a «sin sesión» con aviso.
  useEffect(() => {
    const alcaducar = () => {
      clear_stored_session();
      set_profile(null);
      set_status('anonimo');
      set_sesion_caducada(true);
    };
    window.addEventListener(evento_sesion_caducada, alcaducar);
    return () => window.removeEventListener(evento_sesion_caducada, alcaducar);
  }, []);

  const open_profile = useCallback(
    async (usuario: string) => {
      try {
        set_profile(await service.get_profile());
        set_incomplete(false);
      } catch (error) {
        if (error instanceof api_error && error.status === 401) throw error;
        set_profile({ usuario, friend_code: '', general_seed: usuario });
        set_incomplete(true);
      }
      set_status('listo');
    },
    [service],
  );

  // Restaura la sesión guardada al cargar la página.
  useEffect(() => {
    alive.current = true;
    const stored = load_stored_session();
    if (stored) {
      set_access_token(stored.access_token);
      open_profile(stored.usuario).catch(() => {
        clear_stored_session();
        if (alive.current) {
          set_profile(null);
          set_status('anonimo');
        }
      });
    }
    return () => {
      alive.current = false;
    };
  }, [open_profile]);

  const run = useCallback(async (context: auth_context, fn: () => Promise<void>): Promise<action_result> => {
    try {
      await fn();
      return { ok: true };
    } catch (error) {
      return { ok: false, message: error_message(error, context), retry_in: retry_seconds(error) };
    }
  }, []);

  const start = useCallback(
    async (tokens: { access_token: string; refresh_token: string }, usuario: string) => {
      save_stored_session({ ...tokens, usuario });
      set_sesion_caducada(false);
      await open_profile(usuario);
    },
    [open_profile],
  );

  const value = useMemo<auth_session>(
    () => ({
      status,
      usuario: profile?.usuario ?? null,
      profile,
      profile_incomplete,
      sesion_caducada,
      sign_in: (usuario, clave) =>
        run('login', async () => {
          const name = normalize_usuario(usuario);
          await start(await service.login(name, clave), name);
        }),
      sign_up: (usuario, clave) =>
        run('register', async () => {
          const name = normalize_usuario(usuario);
          await start(await service.register(name, clave, turnstile_token), name);
        }),
      sign_out: () => {
        clear_stored_session();
        set_profile(null);
        set_status('anonimo');
      },
      sign_out_everywhere: async () => {
        const result = await run('general', () => service.logout_all());
        if (result.ok) {
          clear_stored_session();
          set_profile(null);
          set_status('anonimo');
        }
        return result;
      },
      change_password: (actual, nueva) =>
        run('change_password', async () => {
          const tokens = await service.change_password(actual, nueva);
          if (tokens) await start(tokens, profile?.usuario ?? '');
        }),
      delete_account: async (usuario, clave_actual) => {
        const result = await run('delete_account', () => service.delete_account(normalize_usuario(usuario), clave_actual));
        if (result.ok) {
          clear_stored_session();
          set_profile(null);
          set_status('anonimo');
        }
        return result;
      },
    }),
    [status, profile, profile_incomplete, sesion_caducada, run, service, start, turnstile_token],
  );

  return <session_context.Provider value={value}>{children}</session_context.Provider>;
}

/** Hook de sesión. Debe usarse dentro de `AuthProvider`. */
export function use_session(): auth_session {
  const ctx = useContext(session_context);
  if (!ctx) throw new Error('use_session debe usarse dentro de <AuthProvider>');
  return ctx;
}
