/**
 * Cliente Realtime FALSO para pruebas (unitarias y E2E): canales simulados que registran `on('broadcast')`,
 * permiten emitir eventos y simular SUBSCRIBED / CHANNEL_ERROR / TIMED_OUT / CLOSED. No usa red ni Supabase.
 */
import type { room_channel_like, room_realtime_client_like } from './room_realtime';

export interface fake_channel extends room_channel_like {
  name: string;
  options?: { config?: Record<string, unknown> };
  removed: boolean;
  /** Entrega un evento Broadcast (`event` = nombre; `payload` = carga). */
  emit(event: string, payload: unknown): void;
  /** Simula un cambio de estado del canal. */
  status(status: string): void;
}

export interface fake_realtime_client extends room_realtime_client_like {
  channels: fake_channel[];
  auth_tokens: Array<string | null | undefined>;
  /** Estado con el que responden los canales nuevos (`null` = no responden hasta llamar a `status`). */
  auto_status: string | null;
}

export function create_fake_realtime_client(auto_status: string | null = 'SUBSCRIBED'): fake_realtime_client {
  const client: fake_realtime_client = {
    channels: [],
    auth_tokens: [],
    auto_status,
    realtime: { setAuth: (token) => void client.auth_tokens.push(token) },
    channel(name, options) {
      const listeners = new Map<string, Array<(message: { payload?: unknown }) => void>>();
      let on_status: ((status: string) => void) | undefined;
      const channel: fake_channel = {
        name,
        options,
        removed: false,
        on(_type, filter, callback) {
          listeners.set(filter.event, [...(listeners.get(filter.event) ?? []), callback]);
          return channel;
        },
        subscribe(callback) {
          on_status = callback;
          if (client.auto_status) queueMicrotask(() => on_status?.(client.auto_status as string));
          return channel;
        },
        emit(event, payload) {
          for (const callback of listeners.get(event) ?? []) callback({ payload });
        },
        status(status) {
          on_status?.(status);
        },
      };
      client.channels.push(channel);
      return channel;
    },
    removeChannel(channel) {
      (channel as fake_channel).removed = true;
    },
  };
  return client;
}
