import type { room_shot, end_reason } from './types';
import type { chat_message } from '../chat/types';

/** Eventos del canal Realtime `room:<code>` (contrato) más `presence` y `resync`. */
export type room_event =
  | { type: 'player_joined'; code: string; guest: { id: string; nickname: string } }
  | { type: 'player_ready'; code: string; player_id: string }
  /** Fase 3 · sala `artefactos`: el jugador lleva este artículo (visible para ambos antes del primer disparo). */
  | { type: 'loadout_declared'; code: string; player_id: string; item_id: string; charges_left: number }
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
  /**
   * Opcional (solo el sondeo): `fast` acelera el respaldo mientras se espera al rival (su turno, sala en espera);
   * en reposo vuelve al ritmo lento. Con Realtime no hace falta y se ignora.
   */
  set_pace?(fast: boolean): void;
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

export interface polling_options {
  /** Intervalo rápido (espera del rival). Por defecto `min(idle, 900)` ms. */
  fast_ms?: number;
  /** Intervalo con la pestaña oculta. Por defecto `max(6·idle, 15 s)`. */
  hidden_ms?: number;
}

/**
 * Origen de respaldo por sondeo: emite `resync` cada `idle_ms` (o `fast_ms` si se pidió ritmo rápido con
 * `set_pace`; lento con la pestaña oculta, y un `resync` inmediato al volver a verla). Sirve cuando Realtime
 * no está disponible (el cliente reconcilia con `GET /api/rooms/state`) y para probar con dos contextos.
 */
export function create_polling_events_source(idle_ms = 2500, options: polling_options = {}): room_events_source {
  const fast_ms = options.fast_ms ?? Math.min(idle_ms, 900);
  const hidden_ms = options.hidden_ms ?? Math.max(idle_ms * 6, 15_000);
  let fast = false;
  const reschedulers = new Set<() => void>();
  const is_hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';
  return {
    subscribe(code, handler) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const schedule = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          handler({ type: 'resync', code });
          schedule();
        }, is_hidden() ? hidden_ms : fast ? fast_ms : idle_ms);
      };
      const on_visible = () => {
        if (is_hidden()) return;
        handler({ type: 'resync', code });
        schedule();
      };
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', on_visible);
      reschedulers.add(schedule);
      schedule();
      return () => {
        clearTimeout(timer);
        reschedulers.delete(schedule);
        if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', on_visible);
      };
    },
    set_pace(next) {
      if (next === fast) return;
      fast = next;
      for (const reschedule of reschedulers) reschedule();
    },
  };
}
