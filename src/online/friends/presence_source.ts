import type { presence_status } from './types';

/** Mapa `user_id → estado` de los amigos conectados. Quien no aparece está desconectado. */
export type presence_map = Readonly<Record<string, presence_status>>;

/** `connected`: hay datos de presencia; `unavailable`: sin tiempo real (la lista se muestra sin estados). */
export type presence_connection = 'connected' | 'unavailable';

export interface presence_snapshot {
  connection: presence_connection;
  statuses: presence_map;
}

/**
 * Abstracción de la presencia. La implementación real (canal `presence:global` de Supabase Realtime)
 * llegará aparte; la interfaz y `mock_presence.ts` permiten desarrollar y probar sin backend.
 */
export interface presence_source {
  /** Llama al oyente de inmediato con el estado actual y en cada cambio. Devuelve la función para cancelar. */
  subscribe(listener: (snapshot: presence_snapshot) => void): () => void;
  /** Publica mi propio estado. La carga publicada contiene solo `user_id` y `status`. */
  publish(status: presence_status): void;
  /** Deja de aparecer como conectado. */
  leave(): void;
}

/** Fuente nula: sin tiempo real. Es la usada cuando no hay canal disponible. */
export const unavailable_presence: presence_source = {
  subscribe(listener) {
    listener({ connection: 'unavailable', statuses: {} });
    return () => undefined;
  },
  publish() {},
  leave() {},
};
