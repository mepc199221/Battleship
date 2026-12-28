/**
 * Avisos de reto reales: el servidor (`POST /api/rooms/challenge`) publica por Broadcast REST
 * `challenge_received { code, from_id }` en el canal privado `user:<mi id>` (docs/online/CONTRATOS.md).
 * Sin verificar contra un Realtime real (no se llamó a Supabase): la autorización del canal `user:<id>` la define el backend.
 */
import type { realtime_client_like } from './presence_realtime';
import type { challenge_source } from './sim_sources';

interface broadcast_channel {
  on(type: 'broadcast', filter: { event: string }, callback: (message: { payload?: { code?: string; from_id?: string; rules?: string } }) => void): broadcast_channel;
  subscribe(): broadcast_channel;
}
type client_with_broadcast = { channel(name: string, options?: { config?: Record<string, unknown> }): unknown; removeChannel(channel: unknown): unknown };

export function create_realtime_challenges(options: {
  my_user_id: string;
  access_token?: string | null;
  load_client: () => Promise<realtime_client_like | null>;
  nickname_of: (user_id: string) => string | undefined;
}): challenge_source {
  return {
    subscribe(listener) {
      let channel: unknown = null;
      let client: client_with_broadcast | null = null;
      let closed = false;
      void options.load_client().then((loaded) => {
        if (!loaded || closed) return;
        client = loaded as unknown as client_with_broadcast;
        if (options.access_token) loaded.realtime?.setAuth(options.access_token);
        const ch = client.channel(`user:${options.my_user_id}`, { config: { private: true } }) as broadcast_channel;
        channel = ch;
        ch.on('broadcast', { event: 'challenge_received' }, ({ payload }) => {
          if (!payload?.code || !payload.from_id) return;
          listener({ code: payload.code, from_id: payload.from_id, from_nickname: options.nickname_of(payload.from_id) ?? 'Un amigo', ...(payload.rules === 'artefactos' ? { rules: 'artefactos' as const } : {}) });
        }).subscribe();
      });
      return () => {
        closed = true;
        if (client && channel) void client.removeChannel(channel);
      };
    },
  };
}
