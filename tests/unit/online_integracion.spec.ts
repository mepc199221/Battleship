import { expect, test } from '@playwright/test';
import { api_error } from '../../src/online/http';
import { parse_online_route } from '../../src/online/app/online_routes';
import { channel_name, create_realtime_presence, type channel_like, type realtime_client_like } from '../../src/online/app/presence_realtime';
import { adapt_state } from '../../src/online/rooms/state_adapter';
import { retry_seconds } from '../../src/online/auth/errors';

class fake_channel implements channel_like {
  handlers: Array<() => void> = [];
  tracked: Array<Record<string, unknown>> = [];
  state: Record<string, Array<Record<string, unknown>>> = {};
  constructor(public name: string, public options: unknown) {}
  on(_t: 'presence', _f: unknown, cb: () => void) {
    this.handlers.push(cb);
    return this;
  }
  subscribe(cb?: (s: string) => void) {
    cb?.('SUBSCRIBED');
    return this;
  }
  async track(p: Record<string, unknown>) {
    this.tracked.push(p);
  }
  async untrack() {}
  presenceState() {
    return this.state;
  }
  fire() {
    this.handlers.forEach((h) => h());
  }
}

test.describe('Integración online: unidades', () => {
  test('presencia real: canal privado por persona, solo publica en el propio y refresh abandona a quien ya no es amigo', async () => {
    const channels = new Map<string, fake_channel>();
    const removed: string[] = [];
    const client: realtime_client_like = {
      channel: (name, options) => {
        const c = new fake_channel(name, options);
        channels.set(name, c);
        return c;
      },
      removeChannel: (c) => void removed.push((c as fake_channel).name),
    };
    let friends = ['f1', 'f2'];
    const presence = create_realtime_presence({ my_user_id: 'yo', list_friend_ids: async () => friends, load_client: async () => client });
    const seen: Array<Record<string, string>> = [];
    presence.subscribe((s) => seen.push({ ...s.statuses }));
    presence.publish('online');
    await expect.poll(() => channels.size).toBe(3);
    expect([...channels.keys()].sort()).toEqual([channel_name('f1'), channel_name('f2'), channel_name('yo')].sort());
    expect(channels.get('presence:user:yo')!.options).toMatchObject({ config: { private: true } });
    expect(channels.get('presence:user:yo')!.tracked).toEqual([{ user_id: 'yo', status: 'online' }]);
    expect(channels.get('presence:user:f1')!.tracked).toEqual([]); // nunca publica en el canal ajeno

    const f1 = channels.get('presence:user:f1')!;
    f1.state = { k: [{ user_id: 'f1', status: 'in_game' }, { user_id: 'f1', status: 'away' }] };
    f1.fire();
    expect(seen.at(-1)).toEqual({ f1: 'in_game' });
    f1.state = {};
    f1.fire();
    expect(seen.at(-1)).toEqual({});

    friends = ['f1'];
    presence.refresh();
    await expect.poll(() => removed).toContain('presence:user:f2');
  });

  test('presencia real: sin cliente de Supabase queda «unavailable»', async () => {
    const presence = create_realtime_presence({ my_user_id: 'yo', list_friend_ids: async () => [], load_client: async () => null });
    const seen: string[] = [];
    presence.subscribe((s) => seen.push(s.connection));
    await expect.poll(() => seen.at(-1)).toBe('unavailable');
  });

  test('adaptador del estado real (player_view) a room_state', () => {
    const s = adapt_state(
      {
        code: 'ABC234', status: 'battle', you_id: 'a', opponent_id: 'b', turn_player_id: 'a', turn_deadline: 1_700_000_045_000, winner_id: null, end_reason: null,
        you_ready: true, opponent_ready: true, own_fleet: [{ id: 'destroyer', cells: ['A1', 'B1'] }],
        shots_fired: [{ n: 1, cell: 'C3', result: 'sunk', ship_id: 'destroyer' }], shots_received: [{ n: 2, cell: 'A1', result: 'hit', ship_id: 'destroyer' }],
        sunk_enemy: [{ ship_id: 'destroyer', cells: ['C3', 'D3'] }], opponent_disconnected: true, opponent_abandon_in_s: 30,
        rematch: { you: false, opponent: true, code: null }, server_now: 1_700_000_000_000,
      },
      { me_nickname: 'ana', nickname_of: (id) => (id === 'b' ? 'beto' : undefined) },
    );
    expect(s.me).toEqual({ id: 'a', nickname: 'ana' });
    expect(s.opponent).toEqual({ id: 'b', nickname: 'beto' });
    expect(s.shots.map((x) => [x.n, x.shooter_id])).toEqual([[1, 'a'], [2, 'b']]);
    expect(s.shots[0].sunk_cells).toEqual(['C3', 'D3']);
    expect(s.opponent_connected).toBe(false);
    expect(s.turn_deadline).toBe(new Date(1_700_000_045_000).toISOString());
    expect(s.opponent_abandon_at).toBe(new Date(1_700_000_030_000).toISOString());
    expect(s.rematch).toEqual({ me: false, opponent: true });
  });

  test('rutas /sala e /invitar, y retry_after_s del 429', () => {
    expect(parse_online_route('/sala/abc234')).toEqual({ kind: 'room', code: 'ABC234' });
    expect(parse_online_route('/invitar/XYZ12345')).toEqual({ kind: 'invite', code: 'XYZ12345' });
    expect(parse_online_route('/')).toBeNull();
    expect(parse_online_route('/sala/ab')).toBeNull();
    expect(retry_seconds(new api_error('rate_limited', 'Estás enviando mensajes demasiado rápido.', 429, 7))).toBe(7);
  });
});
