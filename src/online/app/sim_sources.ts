/**
 * Presencia y avisos de reto del servidor simulado (`/api/sim/*`), por sondeo. Sirven en desarrollo sin backend y en
 * las pruebas E2E con varios navegadores. En producción el equivalente real es Supabase Realtime
 * (`presence:user:<id>` y `user:<id>`).
 */
import { api } from '../http';
import type { presence_snapshot, presence_source } from '../friends/presence_source';
import type { presence_status } from '../friends/types';
import type { sim_challenge } from './sim_backend';

export interface challenge_source {
  /** Llama al oyente por cada reto recibido. Devuelve la función para cancelar. */
  subscribe(listener: (challenge: sim_challenge) => void): () => void;
}

export function create_polling_presence(interval_ms = 2000): presence_source & { refresh(): void } {
  const listeners = new Set<(snapshot: presence_snapshot) => void>();
  let timer: ReturnType<typeof setInterval> | null = null;

  const poll = async () => {
    let snapshot: presence_snapshot;
    try {
      const { statuses } = await api.get<{ statuses: Record<string, presence_status> }>('/api/sim/presence');
      snapshot = { connection: 'connected', statuses };
    } catch {
      snapshot = { connection: 'unavailable', statuses: {} };
    }
    listeners.forEach((l) => l(snapshot));
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      listener({ connection: 'connected', statuses: {} });
      if (!timer) {
        void poll();
        timer = setInterval(() => void poll(), interval_ms);
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && timer) {
          clearInterval(timer);
          timer = null;
        }
      };
    },
    publish(status) {
      void api.post('/api/sim/presence', { status }).catch(() => undefined);
    },
    leave() {
      void api.delete('/api/sim/presence').catch(() => undefined);
    },
    refresh() {
      void poll();
    },
  };
}

export function create_polling_challenges(interval_ms = 2000): challenge_source {
  return {
    subscribe(listener) {
      const timer = setInterval(() => {
        api
          .get<{ challenges: sim_challenge[] }>('/api/sim/challenges')
          .then((res) => res.challenges.forEach(listener))
          .catch(() => undefined);
      }, interval_ms);
      return () => clearInterval(timer);
    },
  };
}
