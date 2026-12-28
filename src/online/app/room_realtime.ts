/**
 * Eventos de sala reales sobre Supabase Realtime (contrato en docs/online/CONTRATOS.md, sección Realtime).
 *  - Canal PRIVADO `room:<CÓDIGO>` (código en mayúsculas); el servidor publica por Broadcast REST y la política
 *    `0008_realtime_canales.sql` solo deja escuchar a anfitrión, invitado y retado. El cliente nunca publica.
 *  - Los eventos aceleran, pero NO son la única fuente de verdad: mientras el canal está SUBSCRIBED queda un sondeo
 *    de respaldo lento (`resync` cada `live_backup_ms`); sin canal (cargando, error, cierre) se vuelve al ritmo
 *    normal del sondeo (con `set_pace`), de modo que sin Realtime todo funciona igual que antes.
 *  - Una sola suscripción por sala aunque la usen varios consumidores (partida y chat), con conteo de referencias.
 *  - No se registra nada en consola (los eventos de chat contienen texto de personas).
 */
import { create_polling_events_source, type room_event, type room_event_handler, type room_events_source } from '../rooms/room_events';

/** Subconjunto estructural de `RealtimeChannel` que se usa (facilita sustituirlo en pruebas). */
export interface room_channel_like {
  on(type: 'broadcast', filter: { event: string }, callback: (message: { payload?: unknown }) => void): room_channel_like;
  subscribe(callback?: (status: string) => void): room_channel_like;
}
export interface room_realtime_client_like {
  channel(name: string, options?: { config?: Record<string, unknown> }): room_channel_like;
  removeChannel(channel: room_channel_like): Promise<unknown> | unknown;
  realtime?: { setAuth(token?: string | null): unknown };
}

export interface realtime_room_options {
  access_token?: string | null;
  /** Carga diferida del cliente (en la aplicación: `load_supabase_client(access_token)`). */
  load_client: () => Promise<room_realtime_client_like | null>;
  /** Ritmo normal del sondeo cuando no hay canal (`idle`; el rápido es `min(idle, 900)`). Por defecto 2500 ms. */
  fallback_idle_ms?: number;
  /** Respaldo con el canal suscrito. Por defecto 9 s. */
  live_backup_ms?: number;
  /** Respaldo con el canal suscrito y la pestaña oculta. Por defecto 25 s. */
  live_hidden_ms?: number;
}

export const room_topic = (code: string): string => `room:${code.toUpperCase()}`;

/** Eventos que publica el servidor en `room:<CÓDIGO>` (api/_lib/rooms/types.ts y api/_lib/chat/message.ts). */
const known = ['player_joined', 'player_ready', 'battle_started', 'shot_resolved', 'turn_changed', 'game_over', 'rematch_requested', 'rematch_created', 'chat'] as const;
type known_type = (typeof known)[number];

const is_object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Valida mínimamente la forma que REALMENTE envía el servidor y devuelve la señal para el cliente, o `null` si se debe ignorar.
 * Los eventos son avisos de que algo cambió: el estado y el chat se reconcilian al instante con `GET /api/rooms/state` y
 * `GET /api/rooms/chat` (los datos oficiales), así que cada aviso válido se traduce en un `resync`. El servidor NO repite el código
 * de la sala en la carga (lo da el canal), por eso no se exige; y su forma difiere de los eventos del sondeo (otros nombres de
 * campos, `turn_deadline` numérico, el chat sin `id`): por eso no se aplica la carga directamente.
 */
export function parse_room_event(event_name: string, payload: unknown, code: string): room_event | null {
  if (!known.includes(event_name as known_type) || !is_object(payload) || payload.type !== event_name) return null;
  if (typeof payload.code === 'string' && event_name !== 'rematch_created' && payload.code.toUpperCase() !== code.toUpperCase()) return null; // si trae código, debe ser el de esta sala
  switch (event_name as known_type) {
    case 'shot_resolved':
      if (typeof payload.n !== 'number') return null;
      break;
    case 'chat':
      if (!is_object(payload.message) && typeof payload.body !== 'string') return null; // api/_lib/chat/servicio.ts publica { type, message }
      break;
    case 'turn_changed':
    case 'battle_started':
      if (typeof payload.turn_player_id !== 'string') return null;
      break;
    default:
      break;
  }
  return { type: 'resync', code: code.toUpperCase() };
}

interface entry {
  handlers: Set<room_event_handler>;
  dispose(): void;
}

export function create_realtime_room_events(options: realtime_room_options): room_events_source {
  const fallback_idle_ms = options.fallback_idle_ms ?? 2500;
  const live_backup_ms = options.live_backup_ms ?? 9000;
  const live_hidden_ms = options.live_hidden_ms ?? 25_000;
  const normal = create_polling_events_source(fallback_idle_ms);
  const slow = create_polling_events_source(live_backup_ms, { fast_ms: live_backup_ms, hidden_ms: live_hidden_ms });
  const entries = new Map<string, entry>();
  let client_promise: Promise<room_realtime_client_like | null> | null = null;
  const load = () =>
    (client_promise ??= options.load_client().then(
      (client) => {
        if (client && options.access_token) client.realtime?.setAuth(options.access_token);
        return client;
      },
      () => null,
    ));

  function open(code: string): entry {
    const handlers = new Set<room_event_handler>();
    const emit: room_event_handler = (event) => {
      for (const handler of [...handlers]) handler(event);
    };
    let closed = false;
    let live = false;
    let stop_backup: (() => void) | null = null;
    let channel: room_channel_like | null = null;
    let client: room_realtime_client_like | null = null;

    const set_backup = (is_live: boolean) => {
      stop_backup?.();
      live = is_live;
      stop_backup = (is_live ? slow : normal).subscribe(code, emit);
    };
    set_backup(false); // hasta estar suscrito, igual que hoy

    void load().then((loaded) => {
      if (closed || !loaded) return;
      client = loaded;
      const ch = loaded.channel(room_topic(code), { config: { private: true } });
      channel = ch;
      for (const name of known) {
        ch.on('broadcast', { event: name }, ({ payload }) => {
          if (closed) return;
          const event = parse_room_event(name, payload, code);
          if (event) emit(event);
        });
      }
      ch.subscribe((status) => {
        if (closed) return;
        if (status === 'SUBSCRIBED') {
          const was_live = live;
          if (!was_live) set_backup(true);
          emit({ type: 'resync', code }); // al suscribirse y en cada reconexión: se pudo perder algo sin canal
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          if (live) set_backup(false);
        }
      });
    });

    return {
      handlers,
      dispose() {
        closed = true;
        stop_backup?.();
        stop_backup = null;
        handlers.clear();
        if (client && channel) void client.removeChannel(channel);
        channel = null;
      },
    };
  }

  return {
    subscribe(code, handler) {
      const key = code.toUpperCase();
      let current = entries.get(key);
      if (!current) {
        current = open(key);
        entries.set(key, current);
      }
      const mine = current;
      mine.handlers.add(handler);
      return () => {
        if (!mine.handlers.delete(handler)) return;
        if (mine.handlers.size === 0 && entries.get(key) === mine) {
          entries.delete(key);
          mine.dispose();
        }
      };
    },
    set_pace(fast) {
      normal.set_pace?.(fast);
    },
  };
}
