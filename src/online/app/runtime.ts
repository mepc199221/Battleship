/**
 * Elige el transporte y las fuentes en tiempo real del modo online (una sola vez por página).
 *  - `VITE_API_BASE_URL` definida  → API real (`fetch_transport`); presencia y retos sobre Supabase Realtime si hay
 *    `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` (carga diferida); salas con eventos `room:<code>` por Realtime y sondeo de respaldo (solo sondeo sin Supabase/sesión).
 *  - Sin ella (desarrollo y pruebas) → servidor simulado:
 *      · en memoria dentro de la página (`create_sim_backend`), o
 *      · `?online_api=fetch` (solo modo de prueba): `fetch` a `/api/*`, que las E2E atienden con un servidor compartido.
 */
import { api_base_url, fetch_transport, set_transport } from '../http';
import type { presence_source } from '../friends/presence_source';
import { unavailable_presence } from '../friends/presence_source';
import { create_polling_events_source, type room_events_source } from '../rooms/room_events';
import { create_realtime_challenges } from './challenges_realtime';
import { is_sim_over_fetch, test_poll_ms } from './online_flag';
import { create_realtime_room_events, type room_realtime_client_like } from './room_realtime';
import { create_realtime_presence, type realtime_client_like } from './presence_realtime';
import { create_sim_backend, type sim_backend } from './sim_backend';
import { create_polling_challenges, create_polling_presence, type challenge_source } from './sim_sources';

export type runtime_kind = 'real' | 'sim-fetch' | 'sim-memory';

export interface session_info {
  access_token: string | null;
  /** Id del usuario (en el JWT real, claim `sub`); `null` si no se puede leer. */
  user_id: string | null;
}

export interface online_runtime {
  kind: runtime_kind;
  /** Origen de eventos de sala sin sesión (sondeo o simulado). */
  events: room_events_source | undefined;
  /** Origen de eventos de sala para esta sesión: Realtime `room:<code>` con respaldo por sondeo si hay Supabase y token; si no, `events`. */
  make_events(session: session_info): room_events_source | undefined;
  poll_ms: number;
  make_presence(session: session_info, list_friend_ids: () => Promise<string[]>): presence_source & { refresh?: () => void };
  make_challenges(session: session_info, nickname_of: (id: string) => string | undefined): challenge_source | null;
  /** Solo `sim-memory`: el servidor, para depurar desde la consola. */
  sim?: sim_backend;
}

export function jwt_subject(token: string | null): string | null {
  if (!token) return null;
  try {
    const payload = token.split('.')[1];
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const sub = (JSON.parse(json) as { sub?: unknown }).sub;
    return typeof sub === 'string' ? sub : null;
  } catch {
    return null;
  }
}

/** Cliente de Supabase con carga diferida: el módulo (y `@supabase/supabase-js`) solo se descargan al usar el tiempo real. */
async function load_supabase_client(access_token?: string | null): Promise<realtime_client_like | null> {
  const { obtener_supabase, crear_cliente_realtime } = await import('../../services/supabase_client');
  if (access_token) return crear_cliente_realtime(access_token) as unknown as realtime_client_like | null; // canales privados: con la sesión de la persona
  return obtener_supabase() as unknown as realtime_client_like | null;
}

let cached: online_runtime | null = null;

export function get_online_runtime(): online_runtime {
  if (cached) return cached;
  const poll_ms = test_poll_ms() ?? 2500;
  const base = { poll_ms };

  if (api_base_url()) {
    const supabase_env = import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY;
    set_transport(fetch_transport);
    cached = {
      ...base,
      kind: 'real',
      events: create_polling_events_source(poll_ms),
      make_events: (session) =>
        supabase_env && session.access_token
          ? create_realtime_room_events({ access_token: session.access_token, fallback_idle_ms: poll_ms, load_client: () => load_supabase_client(session.access_token) as Promise<room_realtime_client_like | null> })
          : create_polling_events_source(poll_ms),
      make_presence: (session, list_friend_ids) =>
        supabase_env && session.user_id
          ? create_realtime_presence({ my_user_id: session.user_id, access_token: session.access_token, list_friend_ids, load_client: () => load_supabase_client(session.access_token) })
          : unavailable_presence,
      make_challenges: (session, nickname_of) =>
        supabase_env && session.user_id
          ? create_realtime_challenges({ my_user_id: session.user_id, access_token: session.access_token, load_client: () => load_supabase_client(session.access_token), nickname_of })
          : null,
    };
    return cached;
  }

  const sources = {
    make_presence: () => create_polling_presence(Math.min(poll_ms, 2000)),
    make_challenges: () => create_polling_challenges(Math.min(poll_ms, 2000)),
  };
  if (is_sim_over_fetch()) {
    set_transport(fetch_transport); // la ruta `/api/*` la atiende el servidor simulado del proceso de pruebas
    const events = create_polling_events_source(poll_ms);
    cached = { ...base, kind: 'sim-fetch', events, make_events: () => events, ...sources };
    return cached;
  }
  const sim = create_sim_backend();
  set_transport(sim.transport());
  (window as unknown as { __online_sim__?: sim_backend }).__online_sim__ = sim;
  cached = { ...base, kind: 'sim-memory', events: sim.rooms.events, make_events: () => sim.rooms.events, sim, ...sources };
  return cached;
}
