import { expect, test } from '@playwright/test';
import { create_fake_realtime_client, type fake_channel } from '../../src/online/app/fake_realtime';
import { create_realtime_room_events, parse_room_event } from '../../src/online/app/room_realtime';
import type { room_event } from '../../src/online/rooms/room_events';

/** `room_realtime.ts` con un cliente Realtime falso: eventos, validación, resync, respaldo y limpieza. */

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Cargas con la forma REAL del servidor (api/_lib/rooms/types.ts): sin `code`, `turn_deadline` numérico, chat sin `id`.
const shot = { type: 'shot_resolved', n: 1, shooter_id: 'u1', cell: 'A1', result: 'water', ship_id: null };
const NORMAL = 40;
const BACKUP = 600;

function setup(auto: string | null = 'SUBSCRIBED') {
  const client = create_fake_realtime_client(auto);
  const events = create_realtime_room_events({ access_token: 'tok', load_client: async () => client, fallback_idle_ms: NORMAL, live_backup_ms: BACKUP, live_hidden_ms: BACKUP });
  const received: room_event[] = [];
  const ch = async (): Promise<fake_channel> => {
    await expect.poll(() => client.channels.length).toBeGreaterThan(0);
    return client.channels[0];
  };
  return { client, events, received, ch };
}
const resyncs = (list: room_event[]) => list.filter((e) => e.type === 'resync').length;

test.describe('eventos de sala por Realtime', () => {
  test('canal privado room:<CÓDIGO> en mayúsculas, autenticado con el token', async () => {
    const { client, events, ch } = setup();
    const off = events.subscribe('abc234', () => {});
    const channel = await ch();
    expect(channel.name).toBe('room:ABC234');
    expect(channel.options?.config?.private).toBe(true);
    expect(client.auth_tokens).toEqual(['tok']);
    off();
  });

  test('cada evento real del servidor dispara una actualización inmediata; otra sala, desconocidos o mal formados se ignoran', async () => {
    const { events, received, ch } = setup();
    const off = events.subscribe('ABC234', (e) => received.push(e));
    const channel = await ch();
    await expect.poll(() => resyncs(received)).toBe(1); // el de la suscripción
    channel.emit('shot_resolved', shot);
    channel.emit('turn_changed', { type: 'turn_changed', turn_player_id: 'u1', turn_deadline: 1798420694847, reason: 'shot' });
    channel.emit('chat', { type: 'chat', message: { id: 'm1', sender_id: 'u1', body: 'hola', created_at: '2026-01-01T00:00:00Z' } }); // forma real: api/_lib/chat/servicio.ts
    channel.emit('player_joined', { type: 'player_joined', player_id: 'u2' });
    channel.emit('game_over', { type: 'game_over', winner_id: null, reason: 'timeout' });
    channel.emit('rematch_created', { type: 'rematch_created', code: 'ZZZ999' }); // el código es el de la sala NUEVA
    expect(resyncs(received)).toBe(7);
    channel.emit('shot_resolved', { ...shot, code: 'ZZZ999' }); // dice ser de otra sala
    channel.emit('shot_resolved', { ...shot, type: 'hack' }); // type distinto del evento
    channel.emit('shot_resolved', { type: 'shot_resolved' }); // sin n
    channel.emit('chat', { type: 'chat' }); // sin message
    channel.emit('presence', { type: 'presence', user_id: 'u', online: true }); // sin oyente (no es del contrato)
    channel.emit('chat', 'texto');
    expect(resyncs(received)).toBe(7);
    off();
    expect(parse_room_event('game_over', { type: 'game_over', code: 'abc234', winner_id: null, reason: 'x' }, 'ABC234')).toEqual({ type: 'resync', code: 'ABC234' });
    expect(parse_room_event('nada', { type: 'nada' }, 'ABC234')).toBeNull();
  });

  test('resync al quedar SUBSCRIBED y en cada reconexión', async () => {
    const { events, received, ch } = setup('SUBSCRIBED');
    const off = events.subscribe('ABC234', (e) => received.push(e));
    const channel = await ch();
    await expect.poll(() => resyncs(received)).toBe(1);
    channel.status('CHANNEL_ERROR');
    channel.status('SUBSCRIBED'); // reconexión
    expect(resyncs(received)).toBeGreaterThanOrEqual(2);
    off();
  });

  test('sin canal el respaldo va al ritmo rápido; suscrito, lento; al caer vuelve al rápido', async () => {
    const { events, received, ch } = setup(null);
    const off = events.subscribe('ABC234', (e) => received.push(e));
    const channel = await ch();
    await wait(NORMAL * 8);
    expect(resyncs(received)).toBeGreaterThanOrEqual(4); // sondeo normal mientras no hay canal
    channel.status('SUBSCRIBED');
    const after_subscribe = resyncs(received); // incluye el resync de suscripción
    await wait(NORMAL * 8);
    expect(resyncs(received)).toBe(after_subscribe); // respaldo lento: nada en 320 ms
    channel.status('TIMED_OUT');
    const down = resyncs(received);
    await wait(NORMAL * 8);
    expect(resyncs(received)).toBeGreaterThanOrEqual(down + 4);
    channel.status('CLOSED');
    off();
  });

  test('si el cliente no carga (sin Realtime) todo queda en sondeo normal', async () => {
    const events = create_realtime_room_events({ load_client: async () => null, fallback_idle_ms: NORMAL });
    const received: room_event[] = [];
    const off = events.subscribe('ABC234', (e) => received.push(e));
    await wait(NORMAL * 6);
    expect(resyncs(received)).toBeGreaterThanOrEqual(3);
    off();
    const failing = create_realtime_room_events({ load_client: async () => Promise.reject(new Error('x')), fallback_idle_ms: NORMAL });
    const other: room_event[] = [];
    const off2 = failing.subscribe('ABC234', (e) => other.push(e));
    await wait(NORMAL * 6);
    expect(resyncs(other)).toBeGreaterThanOrEqual(3);
    off2();
  });

  test('set_pace acelera el sondeo normal (sin canal)', async () => {
    const events = create_realtime_room_events({ load_client: async () => null, fallback_idle_ms: 2000 });
    const received: room_event[] = [];
    const off = events.subscribe('ABC234', (e) => received.push(e));
    await wait(300);
    expect(resyncs(received)).toBe(0);
    events.set_pace?.(true); // rápido = min(2000, 900) ms
    await wait(1100);
    expect(resyncs(received)).toBeGreaterThanOrEqual(1);
    off();
  });

  test('dos suscriptores comparten un solo canal; al salir el último se limpia todo', async () => {
    const { client, events, ch } = setup();
    const a: room_event[] = [];
    const b: room_event[] = [];
    const off_a = events.subscribe('ABC234', (e) => a.push(e));
    const off_b = events.subscribe('abc234', (e) => b.push(e));
    const channel = await ch();
    await expect.poll(() => resyncs(a)).toBeGreaterThanOrEqual(1); // el de la suscripción
    const antes_a = resyncs(a), antes_b = resyncs(b);
    channel.emit('shot_resolved', shot);
    expect(resyncs(a)).toBe(antes_a + 1); // los dos suscriptores reciben el aviso
    expect(resyncs(b)).toBe(antes_b + 1);
    expect(client.channels).toHaveLength(1);
    off_a();
    off_a(); // idempotente
    expect(channel.removed).toBe(false);
    off_b();
    expect(channel.removed).toBe(true);
    const n = a.length + b.length;
    channel.emit('shot_resolved', shot);
    await wait(NORMAL * 5);
    expect(a.length + b.length).toBe(n); // ni eventos ni temporizadores tras desuscribir
    // volver a suscribir abre un canal nuevo
    const off_c = events.subscribe('ABC234', () => {});
    await expect.poll(() => client.channels.length).toBe(2);
    off_c();
  });

  test('desuscribir antes de cargar el cliente no abre canal', async () => {
    const client = create_fake_realtime_client();
    const events = create_realtime_room_events({ load_client: async () => client, fallback_idle_ms: NORMAL });
    events.subscribe('ABC234', () => {})();
    await wait(50);
    expect(client.channels).toHaveLength(0);
  });
});

// Contrato con el servidor: cada evento que PUBLICA api/_lib/rooms/types.ts debe ser aceptado por el cliente (antes se descartaban todos
// porque el cliente exigía un `code` que el servidor no envía). Si el servidor cambia un evento, este tipo obliga a revisar el cliente.
import type { room_event as server_event } from '../../api/_lib/rooms/types';
test('el cliente acepta todos los eventos reales del servidor', () => {
  const del_servidor: server_event[] = [
    { type: 'player_joined', player_id: 'u2' },
    { type: 'player_ready', player_id: 'u2' },
    { type: 'battle_started', turn_player_id: 'u1', turn_deadline: 1 },
    { type: 'shot_resolved', n: 1, shooter_id: 'u1', cell: 'A1', result: 'hit', ship_id: null },
    { type: 'turn_changed', turn_player_id: 'u2', turn_deadline: 1, reason: 'shot' },
    { type: 'game_over', winner_id: 'u1', reason: 'victory' },
    { type: 'rematch_requested', player_id: 'u1' },
    { type: 'rematch_created', code: 'ZZZ999' },
  ] as unknown as server_event[];
  for (const e of del_servidor) expect(parse_room_event(e.type, e, 'ABC234'), e.type).toEqual({ type: 'resync', code: 'ABC234' });
  expect(parse_room_event('chat', { type: 'chat', message: { id: 'm1', sender_id: 'u1', body: 'hola', created_at: '2026-01-01T00:00:00Z' } }, 'ABC234')).toEqual({ type: 'resync', code: 'ABC234' });
});
