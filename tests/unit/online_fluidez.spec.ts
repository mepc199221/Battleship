import { expect, test } from '@playwright/test';
import { create_polling_events_source, type room_event } from '../../src/online/rooms/room_events';
import { apply_shot_event } from '../../src/online/rooms/use_online_match';
import { play_chat_ping, play_turn_alert, set_sound_enabled } from '../../src/services/sound_engine';
import type { room_shot, room_state } from '../../src/online/rooms/types';

test.describe('sondeo adaptativo', () => {
  test('en reposo emite al ritmo lento y con set_pace(true) al rápido; dejar de escuchar lo detiene', async () => {
    const source = create_polling_events_source(200, { fast_ms: 20 });
    let count = 0;
    const stop = source.subscribe('ABC', (e: room_event) => e.type === 'resync' && count++);
    await new Promise((r) => setTimeout(r, 450));
    const idle = count;
    expect(idle).toBeLessThanOrEqual(3);
    source.set_pace!(true);
    await new Promise((r) => setTimeout(r, 300));
    expect(count - idle).toBeGreaterThanOrEqual(6);
    source.set_pace!(false);
    stop();
    const after = count;
    await new Promise((r) => setTimeout(r, 150));
    expect(count).toBe(after);
  });

  test('el ritmo rápido por defecto es ≤ 900 ms y nunca más lento que el de reposo', async () => {
    const source = create_polling_events_source(2500);
    let count = 0;
    const stop = source.subscribe('ABC', () => count++);
    source.set_pace!(true);
    await new Promise((r) => setTimeout(r, 1000));
    stop();
    expect(count).toBeGreaterThanOrEqual(1);
  });
});

test.describe('motor de sonido', () => {
  test('los avisos de turno y de chat respetan el silencio global', () => {
    let oscillators = 0;
    const param = () => ({ setValueAtTime() {}, exponentialRampToValueAtTime() {} });
    class FakeCtx {
      state = 'running';
      currentTime = 0;
      destination = {};
      resume = () => Promise.resolve();
      createOscillator = () => (oscillators++, { type: '', frequency: param(), connect: (x: unknown) => x, start() {}, stop() {} });
      createGain = () => ({ gain: param(), connect: (x: unknown) => x });
    }
    (globalThis as unknown as { window: unknown }).window = { AudioContext: FakeCtx };
    try {
      set_sound_enabled(false);
      play_turn_alert();
      play_chat_ping();
      expect(oscillators).toBe(0);
      set_sound_enabled(true);
      play_turn_alert();
      expect(oscillators).toBe(2);
      play_chat_ping();
      expect(oscillators).toBe(4);
    } finally {
      delete (globalThis as unknown as { window?: unknown }).window;
      set_sound_enabled(true);
    }
  });
});

test.describe('apply_shot_event (disparo optimista)', () => {
  const shot = (n: number): room_shot => ({ n, shooter_id: 'a', cell: 'A1', result: 'water' });
  const base = { shots: [shot(1)] } as unknown as room_state;
  test('aplica el siguiente, ignora duplicados y pide estado completo si hay salto', () => {
    expect(apply_shot_event(base, shot(2))!.shots).toHaveLength(2);
    expect(apply_shot_event(base, shot(1))).toBe(base);
    expect(apply_shot_event(base, shot(3))).toBeNull();
  });
});
