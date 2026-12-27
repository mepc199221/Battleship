import { expect, test } from '@playwright/test';
import { api_error, set_transport } from '../../src/online/http';
import {
  away_after_ms,
  create_mock_friends_api,
  create_mock_presence,
  create_presence_tracker,
  friend_error_message,
  normalize_target,
  parse_invite_path,
  presence_expiry_ms,
} from '../../src/online/friends';
import { block_user, get_friends, remove_friend, respond_request, send_friend_request } from '../../src/online/friends/friends_api';

/** Temporizadores simulados para el servicio de presencia. */
function fake_timers() {
  let now = 0;
  let id = 0;
  const pending = new Map<number, { at: number; fn: () => void }>();
  return {
    set_timeout: (fn: () => void, ms: number) => {
      pending.set(++id, { at: now + ms, fn });
      return id;
    },
    clear_timeout: (h: unknown) => void pending.delete(h as number),
    advance(ms: number) {
      now += ms;
      for (const [k, t] of [...pending]) if (t.at <= now) { pending.delete(k); t.fn(); }
    },
  };
}

test.describe('presencia: servicio de publicación (2.3)', () => {
  test('online al empezar, away tras 5 min sin actividad y vuelve con la actividad', () => {
    const t = fake_timers();
    const source = create_mock_presence();
    const tracker = create_presence_tracker(source, t);
    tracker.start();
    expect(source.my_status()).toBe('online');
    t.advance(away_after_ms - 1);
    expect(source.my_status()).toBe('online');
    t.advance(1);
    expect(source.my_status()).toBe('away');
    tracker.activity();
    expect(source.my_status()).toBe('online');
  });

  test('la actividad reinicia el contador de inactividad', () => {
    const t = fake_timers();
    const source = create_mock_presence();
    const tracker = create_presence_tracker(source, t);
    tracker.start();
    t.advance(away_after_ms - 10);
    tracker.activity();
    t.advance(away_after_ms - 10);
    expect(source.my_status()).toBe('online');
  });

  test('pestaña oculta → away; visible → online', () => {
    const source = create_mock_presence();
    const tracker = create_presence_tracker(source, fake_timers());
    tracker.start();
    tracker.set_visible(false);
    expect(source.my_status()).toBe('away');
    tracker.set_visible(true);
    expect(source.my_status()).toBe('online');
  });

  test('in_game tiene prioridad y se vuelve a online al salir de la sala', () => {
    const t = fake_timers();
    const source = create_mock_presence();
    const tracker = create_presence_tracker(source, t);
    tracker.start();
    tracker.set_in_game(true);
    t.advance(away_after_ms * 2);
    expect(source.my_status()).toBe('in_game');
    tracker.set_in_game(false);
    expect(source.my_status()).toBe('away');
    tracker.activity();
    expect(source.my_status()).toBe('online');
  });

  test('stop deja de aparecer y no publica estados repetidos', () => {
    const source = create_mock_presence('yo');
    const tracker = create_presence_tracker(source, fake_timers());
    tracker.start();
    tracker.activity();
    tracker.activity();
    expect(source.published()).toHaveLength(1);
    tracker.stop();
    expect(source.my_status()).toBeNull();
  });

  test('la carga publicada contiene solo user_id y status (2.4)', () => {
    const source = create_mock_presence('yo');
    create_presence_tracker(source, fake_timers()).start();
    for (const p of source.published()) expect(Object.keys(p).sort()).toEqual(['status', 'user_id']);
  });
});

test.describe('presencia simulada', () => {
  test('el amigo expira a los 60 s sin latido', () => {
    let now = 0;
    const source = create_mock_presence('yo', { now: () => now });
    let last: Record<string, string> = {};
    source.subscribe((s) => (last = { ...s.statuses }));
    source.set_friend('a', 'online');
    expect(last.a).toBe('online');
    now = presence_expiry_ms - 1;
    expect(source.expire()).toBe(0);
    now = presence_expiry_ms;
    expect(source.expire()).toBe(1);
    expect(last.a).toBeUndefined();
  });

  test('sin tiempo real el snapshot queda sin estados', () => {
    const source = create_mock_presence();
    source.set_friend('a', 'online');
    let snap = { connection: '', count: -1 };
    source.subscribe((s) => (snap = { connection: s.connection, count: Object.keys(s.statuses).length }));
    source.set_available(false);
    expect(snap).toEqual({ connection: 'unavailable', count: 0 });
  });
});

test.describe('cliente de amistades con la API simulada (3.1)', () => {
  const setup = () => {
    const mock = create_mock_friends_api();
    set_transport(mock);
    return mock;
  };
  const code_of = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (e) {
      return friend_error_message(e);
    }
    return 'ok';
  };

  test('solicitud por código y por apodo', async () => {
    setup();
    expect(await send_friend_request('ELE555')).toBe('sent');
    expect((await get_friends()).outgoing.map((r) => r.user.nickname)).toContain('elena');
    expect(await code_of(() => send_friend_request('ELENA'))).toBe('Ya hay una solicitud pendiente con esa persona');
  });

  test('mensajes en español: autoamistad, inexistente, duplicado, límite', async () => {
    setup();
    expect(await code_of(() => send_friend_request('ABC123'))).toBe('No puedes agregarte a ti mismo');
    expect(await code_of(() => send_friend_request('NOEXISTE'))).toBe('No encontramos a ese jugador');
    expect(await code_of(() => send_friend_request('lucia'))).toBe('Ya son amigos');
    const many = Array.from({ length: 21 }, (_, i) => ({ user_id: `x${i}`, nickname: `x${i}`, code: `X${i}`, general_seed: `x${i}` }));
    const me = { user_id: 'me', nickname: 'me', code: 'ME', general_seed: 'me' };
    set_transport(create_mock_friends_api({ me, accounts: [me, ...many], friends: [], incoming: [] }));
    for (let i = 0; i < 20; i++) await send_friend_request(`X${i}`);
    expect(await code_of(() => send_friend_request('X20'))).toBe('Tienes demasiadas solicitudes pendientes');
  });

  test('aceptar convierte la solicitud en amistad; rechazar la elimina sin dejar rastro', async () => {
    const mock = setup();
    mock.receive_request('u_elena');
    let ov = await get_friends();
    expect(ov.incoming).toHaveLength(2);
    await respond_request(ov.incoming.find((r) => r.user.nickname === 'bruno')!.id, true);
    await respond_request(ov.incoming.find((r) => r.user.nickname === 'elena')!.id, false);
    ov = await get_friends();
    expect(ov.incoming).toHaveLength(0);
    expect(ov.friends.map((f) => f.nickname)).toContain('bruno');
    expect(ov.friends.map((f) => f.nickname)).not.toContain('elena');
  });

  test('bloquear elimina la amistad y el bloqueado recibe «no encontrado» al reintentar', async () => {
    setup();
    await block_user('u_lucia');
    const ov = await get_friends();
    expect(ov.friends.map((f) => f.nickname)).not.toContain('lucia');
    expect(ov.blocked.map((f) => f.nickname)).toEqual(['lucia']);
    expect(await code_of(() => send_friend_request('lucia'))).toBe('No encontramos a ese jugador');
  });

  test('eliminar amistad y errores de red o servidor', async () => {
    const mock = setup();
    await remove_friend('u_marco');
    expect((await get_friends()).friends.map((f) => f.nickname)).not.toContain('marco');
    mock.fail_next();
    expect(await code_of(() => get_friends())).toMatch(/Sin conexión/);
    mock.fail_next('boom');
    expect(await code_of(() => get_friends())).toBe('No pudimos completar la acción. Inténtalo de nuevo');
    expect(friend_error_message(new api_error('not_addressee', 'x', 403))).toMatch(/recibió/);
  });

  test('enlaces de invitación', () => {
    expect(parse_invite_path('https://x.test/invitar/ABC123')).toBe('ABC123');
    expect(parse_invite_path('/otra/ruta')).toBeNull();
    expect(normalize_target('  https://x.test/invitar/ABC123?a=1 ')).toBe('ABC123');
    expect(normalize_target(' lucia ')).toBe('lucia');
  });
});
