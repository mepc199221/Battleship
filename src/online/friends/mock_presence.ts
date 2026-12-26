import type { presence_map, presence_snapshot, presence_source } from './presence_source';
import type { presence_status } from './types';

/** Un amigo sin latidos durante este tiempo se considera desconectado (spec: máximo 60 s). */
export const presence_expiry_ms = 60_000;

export interface mock_presence_options {
  now?: () => number;
}

export interface mock_presence extends presence_source {
  /** Simula que un amigo publica su estado. */
  set_friend(user_id: string, status: presence_status): void;
  /** Simula que un amigo se desconecta. */
  drop_friend(user_id: string): void;
  /** Simula la caída (o vuelta) del servicio de tiempo real. */
  set_available(available: boolean): void;
  /** Elimina a los amigos con latido vencido; devuelve cuántos expiraron. */
  expire(): number;
  /** Lo último que yo publiqué (`null` si no he publicado o salí). */
  my_status(): presence_status | null;
  /** Cargas publicadas por mí, para inspeccionar que solo llevan `user_id` y `status`. */
  published(): ReadonlyArray<{ user_id: string; status: presence_status }>;
}

/** Presencia simulada en memoria, con expiración por latido. Sin red ni Supabase. */
export function create_mock_presence(my_user_id = 'yo', options: mock_presence_options = {}): mock_presence {
  const now = options.now ?? (() => Date.now());
  const seen = new Map<string, { status: presence_status; at: number }>();
  const listeners = new Set<(snapshot: presence_snapshot) => void>();
  const sent: Array<{ user_id: string; status: presence_status }> = [];
  let available = true;
  let mine: presence_status | null = null;

  const snapshot = (): presence_snapshot => {
    const statuses: Record<string, presence_status> = {};
    if (available) for (const [id, v] of seen) statuses[id] = v.status;
    return { connection: available ? 'connected' : 'unavailable', statuses: statuses as presence_map };
  };
  const emit = () => {
    const s = snapshot();
    listeners.forEach((l) => l(s));
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      listener(snapshot());
      return () => {
        listeners.delete(listener);
      };
    },
    publish(status) {
      mine = status;
      sent.push({ user_id: my_user_id, status });
    },
    leave() {
      mine = null;
    },
    set_friend(user_id, status) {
      seen.set(user_id, { status, at: now() });
      emit();
    },
    drop_friend(user_id) {
      if (seen.delete(user_id)) emit();
    },
    set_available(value) {
      available = value;
      emit();
    },
    expire() {
      let removed = 0;
      for (const [id, v] of seen) {
        if (now() - v.at >= presence_expiry_ms) {
          seen.delete(id);
          removed++;
        }
      }
      if (removed) emit();
      return removed;
    },
    my_status: () => mine,
    published: () => sent,
  };
}
