import type { room_shot, end_reason } from './types';
import type { chat_message } from '../chat/types';

/** Eventos del canal Realtime `room:<code>` (contrato) más `presence` y `resync`. */
export type room_event =
  | { type: 'player_joined'; code: string; guest: { id: string; nickname: string } }
  | { type: 'player_ready'; code: string; player_id: string }
  | { type: 'battle_started'; code: string; turn_player_id: string; turn_deadline: string }
  | { type: 'shot_resolved'; code: string; shot: room_shot }
  | { type: 'turn_changed'; code: string; turn_player_id: string; turn_deadline: string; reason?: 'shot' | 'timeout' }
  | { type: 'game_over'; code: string; winner_id: string | null; end_reason: end_reason }
  | { type: 'chat'; code: string; message: chat_message }
  | { type: 'presence'; code: string; user_id: string; online: boolean }
  /** Señal local: «vuelve a pedir el estado» (sondeo de respaldo, revancha, reconexión). */
  | { type: 'resync'; code: string };

export type room_event_handler = (event: room_event) => void;

/** Origen de eventos de una sala: Supabase Realtime en producción, simulado en desarrollo y pruebas. */
export interface room_events_source {
  subscribe(code: string, handler: room_event_handler): () => void;
}

/** Bus en memoria (lo usa el servidor simulado). */
export function create_event_bus() {
  const handlers = new Map<string, Set<room_event_handler>>();
  return {
    source: {
      subscribe(code, handler) {
        const key = code.toUpperCase();
        if (!handlers.has(key)) handlers.set(key, new Set());
        handlers.get(key)!.add(handler);
        return () => handlers.get(key)?.delete(handler);
      },
    } satisfies room_events_source,
    emit(event: room_event) {
      for (const handler of [...(handlers.get(event.code.toUpperCase()) ?? [])]) handler(event);
    },
  };
}

/**
 * Origen de respaldo por sondeo: emite `resync` cada `interval_ms`. Sirve cuando Realtime no está
 * disponible (el cliente reconcilia con `GET /api/rooms/state`) y para probar con dos contextos de navegador.
 */
export function create_polling_events_source(interval_ms = 2500): room_events_source {
  return {
    subscribe(code, handler) {
      const timer = setInterval(() => handler({ type: 'resync', code }), interval_ms);
      return () => clearInterval(timer);
    },
  };
}
