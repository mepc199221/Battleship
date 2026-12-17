import { expect, test } from '@playwright/test';
import { apply_enemy_shot, apply_player_shot, create_game } from '../../src/engine/game';
import { create_fixed_fleet, create_fixed_player_fleet } from '../../src/engine/fleet';
import { label_to_coord } from '../../src/engine/board';
import { activate_salvo, carryover_reward, max_salvo_stock, salvo_size } from '../../src/engine/power_ups';
import type { game_state } from '../../src/engine/types';

const new_game = (starting_salvos = 0): game_state =>
  create_game({
    country_name: 'Brasil',
    difficulty: 1,
    player_board: create_fixed_player_fleet(),
    enemy_board: create_fixed_fleet(),
    rng_seed: 7,
    at: 0,
    starting_salvos,
  });

/** Dispara en una casilla (por etiqueta) ignorando el turno: devuelve el estado y las recompensas. */
function shoot(state: game_state, label: string) {
  const outcome = apply_player_shot({ ...state, turn: 'player' }, label_to_coord(label)!, 1);
  if (!outcome.ok) throw new Error(`disparo en ${label} rechazado: ${outcome.error}`);
  return outcome;
}

test.describe('motor · ráfagas y recompensas', () => {
  test('la partida empieza sin ráfagas (o con las ganadas antes, hasta el máximo)', () => {
    expect(new_game().power_ups).toMatchObject({ salvo: 0, shots_left: 1, salvo_active: false, streak: 0, earned: 0 });
    expect(new_game(2).power_ups.salvo).toBe(2);
    expect(new_game(99).power_ups.salvo).toBe(max_salvo_stock);
  });

  test('hundir un buque da una ráfaga', () => {
    let state = new_game();
    state = shoot(state, 'A9').state;
    expect(state.power_ups.salvo).toBe(0);
    const sunk = shoot(state, 'B9'); // el destructor (A9-B9)
    expect(sunk.result.outcome).toBe('sunk');
    expect(sunk.rewards).toHaveLength(1);
    expect(sunk.state.power_ups.salvo).toBe(1);
    expect(sunk.state.power_ups.earned).toBe(1);
    expect(sunk.state.log.at(-1)?.text).toContain('+1 ráfaga');
  });

  test('tres aciertos seguidos dan una ráfaga y la racha se reinicia', () => {
    let state = new_game();
    state = shoot(state, 'A1').state;
    state = shoot(state, 'B1').state;
    expect(state.power_ups.streak).toBe(2);
    expect(state.power_ups.salvo).toBe(0);
    const third = shoot(state, 'C1');
    expect(third.rewards).toEqual(['3 aciertos seguidos']);
    expect(third.state.power_ups.salvo).toBe(1);
    expect(third.state.power_ups.streak).toBe(0);
  });

  test('fallar reinicia la racha', () => {
    let state = new_game();
    state = shoot(state, 'A1').state;
    state = shoot(state, 'B1').state;
    state = shoot(state, 'J10').state; // agua
    expect(state.power_ups.streak).toBe(0);
    state = shoot(state, 'C1').state;
    expect(state.power_ups.streak).toBe(1);
    expect(state.power_ups.salvo).toBe(0);
  });

  test('el arsenal tiene un máximo: con el arsenal lleno la recompensa se pierde y se avisa', () => {
    const outcome = (() => {
      const state = shoot(new_game(max_salvo_stock), 'A9').state;
      return shoot(state, 'B9');
    })();
    expect(outcome.rewards).toHaveLength(0);
    expect(outcome.state.power_ups.salvo).toBe(max_salvo_stock);
    expect(outcome.state.log.map((l) => l.text)).toContain('Arsenal de ráfagas lleno.');
  });

  test('la última casilla enemiga da victoria, no recompensa', () => {
    let state = new_game();
    const cells = ['A1', 'B1', 'C1', 'D1', 'E1', 'A3', 'B3', 'C3', 'D3', 'A5', 'B5', 'C5', 'A7', 'B7', 'C7', 'A9'];
    for (const c of cells) state = shoot(state, c).state;
    const last = shoot(state, 'B9');
    expect(last.state.phase).toBe('victory');
    expect(last.rewards).toHaveLength(0);
  });
});

test.describe('motor · activar la ráfaga', () => {
  test('con ráfaga activa hay 3 disparos seguidos y luego responde el enemigo', () => {
    let state = new_game(1);
    const activated = activate_salvo(state, 1);
    if (!activated.ok) throw new Error('no se activó');
    state = activated.state;
    expect(state.power_ups).toMatchObject({ salvo: 0, shots_left: salvo_size, salvo_active: true });

    state = shoot(state, 'J10').state;
    expect(state.turn).toBe('player');
    expect(state.power_ups.shots_left).toBe(2);
    state = shoot(state, 'J9').state;
    expect(state.turn).toBe('player');
    expect(state.power_ups.shots_left).toBe(1);
    state = shoot(state, 'J8').state;
    expect(state.turn).toBe('enemy'); // se acabó la ráfaga
    expect(state.power_ups).toMatchObject({ shots_left: 1, salvo_active: false });
  });

  test('sin ráfaga el turno pasa al enemigo tras un solo disparo', () => {
    const state = shoot(new_game(), 'J10').state;
    expect(state.turn).toBe('enemy');
  });

  test('errores: sin ráfagas, ya activa y fuera de turno', () => {
    expect(activate_salvo(new_game(), 0)).toEqual({ ok: false, error: 'none_left' });
    const active = activate_salvo(new_game(2), 0);
    if (!active.ok) throw new Error('no se activó');
    expect(activate_salvo(active.state, 0)).toEqual({ ok: false, error: 'already_active' });
    expect(activate_salvo({ ...new_game(1), turn: 'enemy' }, 0)).toEqual({ ok: false, error: 'not_your_turn' });
  });

  test('si la ráfaga termina la partida, la victoria gana a los disparos pendientes', () => {
    let state = activate_salvo(new_game(1), 0);
    if (!state.ok) throw new Error('no se activó');
    let current = state.state;
    const cells = ['A1', 'B1', 'C1', 'D1', 'E1', 'A3', 'B3', 'C3', 'D3', 'A5', 'B5', 'C5', 'A7', 'B7', 'C7', 'A9'];
    // Con 3 disparos por turno: se fuerza el turno entre ráfagas igual que en la prueba anterior.
    for (const c of cells) current = shoot(current, c).state;
    const last = shoot(current, 'B9');
    expect(last.state.phase).toBe('victory');
    expect(last.state.turn).toBe('enemy');
  });

  test('el turno del enemigo no consume ni activa ráfagas', () => {
    const before = shoot(new_game(2), 'J10').state;
    const after = apply_enemy_shot(before, 2);
    if (!after.ok) throw new Error('el enemigo no disparó');
    expect(after.state.turn).toBe('player');
    expect(after.state.power_ups).toMatchObject({ salvo: 2, shots_left: 1, salvo_active: false });
  });
});

test('recompensa entre partidas: victoria +1, victoria impecable +2, derrota 0', () => {
  expect(carryover_reward('victory', false)).toBe(1);
  expect(carryover_reward('victory', true)).toBe(2);
  expect(carryover_reward('defeat', true)).toBe(0);
});
