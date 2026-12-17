import { expect, test } from '@playwright/test';
import { create_empty_board, label_to_coord } from '../../src/engine/board';
import { create_fixed_player_fleet } from '../../src/engine/fleet';
import {
  alive_opponents,
  apply_versus_shot,
  create_versus,
  current_player,
  sanitize_names,
  type versus_state,
} from '../../src/engine/versus';

const fleet_cells = ['J1', 'J2', 'J3', 'J4', 'J5', 'H1', 'H2', 'H3', 'H4', 'F1', 'F2', 'F3', 'F6', 'F7', 'F8', 'H6', 'H7'];

const new_versus = (count: number): versus_state =>
  create_versus(
    ['Ana', 'Beto', 'Caro', 'Dani'].slice(0, count),
    Array.from({ length: count }, () => create_fixed_player_fleet()),
    0,
  );

function shoot(state: versus_state, target_id: number, label: string): versus_state {
  const attacker = current_player(state);
  const outcome = apply_versus_shot(state, attacker.id, target_id, label_to_coord(label)!, 1);
  if (!outcome.ok) throw new Error(`disparo de ${attacker.name} a ${target_id} en ${label} rechazado: ${outcome.error}`);
  return outcome.state;
}

test.describe('motor versus · creación', () => {
  test('admite de 2 a 4 jugadores y rechaza el resto', () => {
    for (const n of [2, 3, 4]) expect(new_versus(n).players).toHaveLength(n);
    expect(() => create_versus(['Ana'], [create_empty_board()], 0)).toThrow();
    expect(() => create_versus(['a', 'b', 'c', 'd', 'e'], Array(5).fill(create_empty_board()), 0)).toThrow();
    expect(() => create_versus(['a', 'b'], [create_empty_board()], 0)).toThrow();
  });

  test('empieza el primer jugador, con ids 1..N y sin eliminados', () => {
    const state = new_versus(3);
    expect(state.players.map((p) => p.id)).toEqual([1, 2, 3]);
    expect(current_player(state).name).toBe('Ana');
    expect(state.phase).toBe('battle');
    expect(state.players.every((p) => !p.eliminated)).toBe(true);
    expect(alive_opponents(state, 1).map((p) => p.id)).toEqual([2, 3]);
  });

  test('los nombres se limpian: vacíos → "Jugador N", recortados y sin repetidos', () => {
    expect(sanitize_names(['', '  ', 'Ana'])).toEqual(['Jugador 1', 'Jugador 2', 'Ana']);
    expect(sanitize_names(['Ana', 'ana'])).toEqual(['Ana', 'ana 2']);
    expect(sanitize_names(['x'.repeat(40)])[0]).toHaveLength(14);
    expect(sanitize_names(['  Luis   Pérez  '])).toEqual(['Luis Pérez']);
  });
});

test.describe('motor versus · turnos y disparos', () => {
  test('un disparo afecta solo al tablero elegido y pasa el turno', () => {
    let state = new_versus(3);
    state = shoot(state, 3, 'J1'); // Ana → Caro
    expect(state.players[2].board.shots['0,9']).toBe('hit');
    expect(Object.keys(state.players[1].board.shots)).toHaveLength(0); // Beto intacto
    expect(Object.keys(state.players[0].board.shots)).toHaveLength(0);
    expect(current_player(state).name).toBe('Beto');
    expect(state.last_shot).toMatchObject({ attacker_id: 1, target_id: 3, outcome: 'hit' });
    expect(state.log.at(-1)?.text).toBe('Ana dispara a Caro en J1: ¡IMPACTO!');
  });

  test('el turno rota por todos los jugadores y vuelve al primero', () => {
    let state = new_versus(4);
    const order: string[] = [];
    for (let i = 0; i < 5; i++) {
      order.push(current_player(state).name);
      state = shoot(state, current_player(state).id === 1 ? 2 : 1, water_all[i]);
    }
    expect(order).toEqual(['Ana', 'Beto', 'Caro', 'Dani', 'Ana']);
  });

  test('errores: turno ajeno, dispararse a sí mismo, objetivo inexistente, fuera del radar y casilla repetida', () => {
    const state = new_versus(3);
    const at = label_to_coord('A1')!;
    expect(apply_versus_shot(state, 2, 1, at, 0)).toMatchObject({ ok: false, error: 'not_your_turn' });
    expect(apply_versus_shot(state, 1, 1, at, 0)).toMatchObject({ ok: false, error: 'invalid_target' });
    expect(apply_versus_shot(state, 1, 9, at, 0)).toMatchObject({ ok: false, error: 'invalid_target' });
    expect(apply_versus_shot(state, 1, 2, { row: 10, col: 0 }, 0)).toMatchObject({ ok: false, error: 'out_of_bounds' });

    // Ana→Beto A1, Beto→Caro A1, Caro→Ana A1; vuelve a Ana y repite A1 sobre Beto.
    let after = shoot(state, 2, 'A1');
    after = shoot(after, 3, 'A1');
    after = shoot(after, 1, 'A1');
    expect(current_player(after).name).toBe('Ana');
    expect(apply_versus_shot(after, 1, 2, at, 0)).toMatchObject({ ok: false, error: 'already_shot' });
  });
});

/** Casillas de agua: las columnas A–E no tocan la flota fija (columnas F, H y J). */
const water_all = Array.from({ length: 50 }, (_, i) => `${'ABCDE'[Math.floor(i / 10)]}${(i % 10) + 1}`);

/** Disparo "de relleno" de quien tenga el turno: va a un rival distinto de Ana si lo hay, siempre al agua. */
function filler_shot(state: versus_state): versus_state {
  const shooter = current_player(state);
  const rivals = alive_opponents(state, shooter.id);
  const victim = rivals.find((p) => p.id !== 1) ?? rivals[0];
  const cell = water_all.find((c) => victim.board.shots[`${label_to_coord(c)!.row},${label_to_coord(c)!.col}`] === undefined)!;
  return shoot(state, victim.id, cell);
}

/** Ana hunde toda la flota de `target_id`; los demás hacen disparos de relleno en sus turnos. */
function sink_fleet(state: versus_state, target_id: number): versus_state {
  for (const cell of fleet_cells) {
    while (state.phase === 'battle' && current_player(state).id !== 1) state = filler_shot(state);
    state = shoot(state, target_id, cell);
  }
  return state;
}

test.describe('motor versus · eliminación y victoria', () => {
  test('2 jugadores: hundir las 17 casillas del rival termina la partida y gana quien dispara', () => {
    const state = sink_fleet(new_versus(2), 2);
    expect(state.phase).toBe('finished');
    expect(state.winner_id).toBe(1);
    expect(state.players[1].eliminated).toBe(true);
    expect(state.log.at(-2)?.text).toBe('¡Beto ha sido eliminado!');
    expect(state.log.at(-1)?.text).toContain('Victoria de Ana');
    expect(apply_versus_shot(state, 1, 2, label_to_coord('A1')!, 0)).toMatchObject({ ok: false, error: 'finished' });
  });

  test('3 jugadores: el eliminado sale del turno y ya no es objetivo; gana el último', () => {
    let state = sink_fleet(new_versus(3), 2); // Ana elimina a Beto
    expect(state.phase).toBe('battle');
    expect(state.players[1].eliminated).toBe(true);
    expect(alive_opponents(state, 1).map((p) => p.id)).toEqual([3]);
    expect(apply_versus_shot(state, current_player(state).id, 2, label_to_coord('E10')!, 0)).toMatchObject({ ok: false, error: 'invalid_target' });

    // El turno alterna solo entre Ana (1) y Caro (3).
    const order: number[] = [];
    while (current_player(state).id !== 1 || order.length < 4) {
      order.push(current_player(state).id);
      state = current_player(state).id === 1 ? shoot(state, 3, water_all[40 + order.length]) : filler_shot(state);
      if (order.length > 10) break;
    }
    expect(new Set(order)).toEqual(new Set([1, 3]));

    state = sink_fleet(state, 3);
    expect(state.phase).toBe('finished');
    expect(state.winner_id).toBe(1);
    expect(state.players.filter((p) => p.eliminated).map((p) => p.id)).toEqual([2, 3]);
  });
});
