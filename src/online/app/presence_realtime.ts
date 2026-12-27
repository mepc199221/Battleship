/**
 * Presencia real sobre Supabase Realtime, según `openspec/changes/online-amigos-presencia/design.md` (decisión 2.1):
 * un canal PRIVADO por persona, `presence:user:<user_id>`.
 *  - Yo publico (`track`) solo en mi canal, con la carga `{ user_id, status }`.
 *  - Para ver a mis amigos me suscribo al canal de cada amigo aceptado; la política `presencia_leer_amigos`
 *    (`realtime.messages`) solo deja entrar a amigos, así que nadie ve estados ajenos.
 *  - Realtime cachea la autorización al unirse: tras quitar o bloquear a alguien se llama a `refresh()`, que
 *    abandona los canales de quienes ya no son amigos.
 * El cliente de Supabase se carga de forma diferida (el juego local y la pantalla sin amigos no lo descargan).
 */
import type { presence_snapshot, presence_source } from '../friends/presence_source';
import type { presence_status } from '../friends/types';

/** Subconjunto estructural de `RealtimeChannel`/`SupabaseClient` que se usa (facilita sustituirlo en pruebas). */
export interface channel_like {
  on(type: 'presence', filter: { event: 'sync' | 'join' | 'leave' }, callback: () => void): channel_like;
  subscribe(callback?: (status: string) => void): channel_like;
  track(payload: Record<string, unknown>): Promise<unknown>;
  untrack(): Promise<unknown>;
  presenceState(): Record<string, Array<Record<string, unknown>>>;
}
export interface realtime_client_like {
  channel(name: string, options?: { config?: Record<string, unknown> }): channel_like;
  removeChannel(channel: channel_like): Promise<unknown> | unknown;
  realtime?: { setAuth(token?: string | null): unknown };
}

export interface realtime_presence extends presence_source {
  /** Vuelve a leer la lista de amigos y reajusta los canales (tras agregar, quitar o bloquear). */
  refresh(): void;
}

export interface realtime_presence_options {
  my_user_id: string;
  access_token?: string | null;
  /** Ids de mis amigos aceptados (de `GET /api/friends`). */
  list_friend_ids: () => Promise<string[]>;
  /** Carga diferida del cliente (en la aplicación: `import('../../services/supabase_client')`). */
  load_client: () => Promise<realtime_client_like | null>;
}

export const channel_name = (user_id: string): string => `presence:user:${user_id}`;

const valid: readonly presence_status[] = ['online', 'in_game', 'away'];

function read_status(channel: channel_like): presence_status | null {
  // Varias pestañas del mismo amigo: gana la «mejor» (en partida > en línea > ausente).
  const rank: Record<presence_status, number> = { in_game: 3, online: 2, away: 1 };
  let best: presence_status | null = null;
  for (const entries of Object.values(channel.presenceState())) {
    for (const entry of entries) {
      const status = entry.status as presence_status;
      if (valid.includes(status) && (best === null || rank[status] > rank[best])) best = status;
    }
  }
  return best;
}

export function create_realtime_presence(options: realtime_presence_options): realtime_presence {
  const listeners = new Set<(snapshot: presence_snapshot) => void>();
  const friend_channels = new Map<string, channel_like>();
  const statuses: Record<string, presence_status> = {};
  let client: realtime_client_like | null = null;
  let own: channel_like | null = null;
  let own_ready = false;
  let wanted: presence_status | null = null;
  let connection: presence_snapshot['connection'] = 'connected';
  let started: Promise<void> | null = null;
  let closed = false;

  const emit = () => {
    const snapshot: presence_snapshot = { connection, statuses: { ...statuses } };
    listeners.forEach((l) => l(snapshot));
  };

  function sync_friend(id: string, channel: channel_like) {
    const status = read_status(channel);
    if (status) statuses[id] = status;
    else delete statuses[id];
    emit();
  }

  function join_friend(id: string) {
    if (!client || friend_channels.has(id)) return;
    const channel = client.channel(channel_name(id), { config: { private: true } });
    friend_channels.set(id, channel);
    channel
      .on('presence', { event: 'sync' }, () => sync_friend(id, channel))
      .on('presence', { event: 'join' }, () => sync_friend(id, channel))
      .on('presence', { event: 'leave' }, () => sync_friend(id, channel))
      // Un canal de amigo que falla no tumba la lista: ese amigo se ve desconectado.
      .subscribe();
  }

  async function reconcile() {
    if (!client || closed) return;
    let ids: string[];
    try {
      ids = await options.list_friend_ids();
    } catch {
      return; // la lista de amigos falló: se conservan los canales actuales
    }
    if (closed) return;
    for (const [id, channel] of [...friend_channels]) {
      if (!ids.includes(id)) {
        friend_channels.delete(id);
        delete statuses[id];
        await client.removeChannel(channel);
      }
    }
    for (const id of ids) join_friend(id);
    emit();
  }

  function track() {
    if (own && own_ready && wanted) void own.track({ user_id: options.my_user_id, status: wanted });
  }

  async function start() {
    try {
      client = await options.load_client();
    } catch {
      client = null;
    }
    if (!client || closed) {
      connection = 'unavailable';
      emit();
      return;
    }
    if (options.access_token) client.realtime?.setAuth(options.access_token);
    own = client.channel(channel_name(options.my_user_id), { config: { private: true, presence: { key: options.my_user_id } } });
    own.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        own_ready = true;
        track();
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        own_ready = false;
        connection = 'unavailable'; // sin canal propio no hay presencia: la lista se muestra sin estados
        emit();
      }
    });
    await reconcile();
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      listener({ connection, statuses: { ...statuses } });
      started ??= start();
      return () => {
        listeners.delete(listener);
      };
    },
    publish(status) {
      wanted = status;
      track();
    },
    leave() {
      wanted = null;
      closed = true;
      const current = client;
      if (!current) return;
      if (own) {
        void own.untrack();
        void current.removeChannel(own);
      }
      for (const channel of friend_channels.values()) void current.removeChannel(channel);
      friend_channels.clear();
      own = null;
      own_ready = false;
    },
    refresh() {
      void reconcile();
    },
  };
}
