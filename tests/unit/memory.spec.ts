import { expect, test } from '@playwright/test';
import { choose_enemy_shot } from '../../src/engine/enemy_ai';
import { coord_to_label } from '../../src/engine/board';
import { create_fixed_fleet, create_fixed_player_fleet, create_learned_fleet, create_random_fleet } from '../../src/engine/fleet';
import { apply_enemy_shot, apply_player_shot, create_game } from '../../src/engine/game';
import {
  confianza_ia,
  construir_partida,
  crear_aprendizaje_ia,
  crear_memoria_vacia,
  es_memoria_valida,
  es_partida_valida,
  max_partidas_guardadas,
  prior_ataque,
  prior_defensa,
  recalcular_aprendizaje,
  registrar_partida,
  resumir_memoria,
  serializar_memoria,
  type partida_registrada,
} from '../../src/engine/memory';
import { create_rng } from '../../src/engine/rng';
import type { game_state } from '../../src/engine/types';

/** Juega una partida completa con la flota fija: el jugador dispara en `orden` y la IA responde. */
function jugar_partida(inicio_ms: number, orden: string[]): game_state {
  let state = create_game({
    country_name: 'Brasil',
    difficulty: 2,
    player_board: create_fixed_player_fleet(),
    enemy_board: create_fixed_fleet(),
    rng_seed: 99,
    at: inicio_ms,
  });
  for (const label of orden) {
    const col = 'ABCDEFGHIJ'.indexOf(label[0]);
    const player = apply_player_shot(state, { row: Number(label.slice(1)) - 1, col }, inicio_ms);
    expect(player.ok).toBe(true);
    state = player.state;
    if (state.phase !== 'battle') break;
    state = apply_enemy_shot(state, inicio_ms).state;
  }
  return state;
}

const celdas_enemigas = ['A1', 'B1', 'C1', 'D1', 'E1', 'A3', 'B3', 'C3', 'D3', 'A5', 'B5', 'C5', 'A7', 'B7', 'C7', 'A9', 'B9'];

function partida_ganada(inicio_ms = 1_700_000_000_000): partida_registrada {
  const final = jugar_partida(inicio_ms, celdas_enemigas);
  expect(final.phase).toBe('victory');
  return construir_partida(final, inicio_ms + 60_000);
}

test.describe('memoria · bitácora', () => {
  test('una partida terminada se convierte en un registro válido y completo', () => {
    const partida = partida_ganada();
    expect(es_partida_valida(partida)).toBe(true);
    expect(partida).toMatchObject({ id: 'p-1700000000000', pais: 'Brasil', nivel: 2, resultado: 'victoria', turnos: 17 });
    expect(partida.flota_jugador).toHaveLength(5);
    expect(partida.flota_enemiga[0]).toMatchObject({ id: 'carrier', celdas: ['A1', 'B1', 'C1', 'D1', 'E1'] });
    expect(partida.disparos.filter((d) => d.quien === 'jugador')).toHaveLength(17);
    expect(partida.disparos.filter((d) => d.quien === 'enemigo')).toHaveLength(16); // gana antes de la réplica
    expect(partida.disparos.at(-1)).toMatchObject({ quien: 'jugador', celda: 'B9', resultado: 'hundido', barco: 'Destructor' });
  });

  test('registrar_partida acumula estadísticas y mapas de calor', () => {
    const memoria = registrar_partida(crear_memoria_vacia(), partida_ganada());
    const a = memoria.aprendizaje;
    expect(a).toMatchObject({ partidas_totales: 1, victorias_jugador: 1, derrotas_jugador: 0, disparos_jugador: 17, aciertos_jugador: 17, disparos_enemigo: 16 });
    expect(a.por_pais['Brasil']).toEqual({ partidas: 1, victorias_jugador: 1 });
    // flota fija del jugador: portaaviones vertical en la columna J (índice 9), filas 1-5
    expect(a.mapa_barcos_jugador[0][9]).toBe(1);
    expect(a.mapa_barcos_jugador[4][9]).toBe(1);
    expect(a.mapa_barcos_jugador[9][9]).toBe(0);
    expect(a.mapa_barcos_jugador.flat().reduce((s, v) => s + v, 0)).toBe(17);
    // el jugador disparó a A1 una vez
    expect(a.mapa_disparos_jugador[0][0]).toBe(1);
    expect(a.mapa_disparos_jugador.flat().reduce((s, v) => s + v, 0)).toBe(17);
    expect(es_memoria_valida(memoria)).toBe(true);
  });

  test('es idempotente (mismo id) y el aprendizaje se puede recalcular desde las partidas', () => {
    const p1 = partida_ganada(1_700_000_000_000);
    const p2 = partida_ganada(1_700_000_100_000);
    let memoria = registrar_partida(registrar_partida(crear_memoria_vacia(), p1), p2);
    expect(registrar_partida(memoria, p1)).toBe(memoria);
    expect(memoria.aprendizaje.partidas_totales).toBe(2);
    expect(recalcular_aprendizaje(memoria.partidas)).toEqual(memoria.aprendizaje);
    memoria = registrar_partida(memoria, { ...p1, id: 'p-1', resultado: 'derrota' });
    expect(resumir_memoria(memoria)).toMatchObject({ partidas_totales: 3, victorias_jugador: 2, derrotas_jugador: 1 });
  });

  test('guarda como máximo 500 partidas en detalle pero conserva el aprendizaje de todas', () => {
    const base = partida_ganada();
    let memoria = crear_memoria_vacia();
    for (let i = 0; i < max_partidas_guardadas + 5; i++) memoria = registrar_partida(memoria, { ...base, id: `p-${i + 1}` });
    expect(memoria.partidas).toHaveLength(max_partidas_guardadas);
    expect(memoria.aprendizaje.partidas_totales).toBe(max_partidas_guardadas + 5);
    expect(memoria.partidas[0].id).toBe('p-6');
  });

  test('serializar → JSON.parse conserva todo y las matrices quedan una fila por línea', () => {
    const memoria = registrar_partida(crear_memoria_vacia(), partida_ganada());
    const texto = serializar_memoria(memoria);
    expect(JSON.parse(texto)).toEqual(memoria);
    expect(texto).toMatch(/"mapa_barcos_jugador": \[\n\s+\[0, 0, 0, 0, 0, 1, 0, 1, 0, 1\],/);
    expect(texto.split('\n').length).toBeLessThan(120);
  });

  test('la validación rechaza registros manipulados o corruptos', () => {
    const buena = partida_ganada();
    expect(es_partida_valida({ ...buena, pais: '__proto__<script>' })).toBe(false);
    expect(es_partida_valida({ ...buena, id: 'x' })).toBe(false);
    expect(es_partida_valida({ ...buena, disparos: [{ n: 1, quien: 'jugador', celda: 'K11', resultado: 'agua' }] })).toBe(false);
    expect(es_partida_valida({ ...buena, nivel: 9 })).toBe(false);
    expect(es_partida_valida(null)).toBe(false);
    const memoria = crear_memoria_vacia();
    expect(es_memoria_valida({ ...memoria, version: 99 })).toBe(false);
    expect(es_memoria_valida({ ...memoria, aprendizaje: { ...memoria.aprendizaje, mapa_barcos_jugador: [[1]] } })).toBe(false);
  });
});

test.describe('memoria · aprendizaje de la IA', () => {
  test('sin partidas la IA no tiene conocimiento; la confianza crece hasta 10 partidas', () => {
    const vacia = crear_memoria_vacia();
    expect(crear_aprendizaje_ia(vacia)).toBeNull();
    expect(crear_aprendizaje_ia(null)).toBeNull();
    expect(prior_ataque(vacia)).toBeNull();
    const una = registrar_partida(vacia, partida_ganada());
    expect(confianza_ia(una)).toBeCloseTo(0.1);
    expect(crear_aprendizaje_ia(una)?.attack_prior[9]).toBe(1); // J1 es una celda de barco
  });

  test('ataque: la IA busca más donde el jugador solía esconder sus barcos', () => {
    const tablero = create_fixed_player_fleet();
    const caliente = 9 * 10 + 9; // J10
    const prior = Array.from({ length: 100 }, (_, i) => (i === caliente ? 1 : 0));
    const primeros_disparos = (learning: { attack_prior: number[]; confidence: number } | null): number => {
      let veces = 0;
      for (let seed = 1; seed <= 400; seed++) {
        if (coord_to_label(choose_enemy_shot(tablero, 1, create_rng(seed), learning)) === 'J10') veces++;
      }
      return veces;
    };
    const sin_memoria = primeros_disparos(null);
    const con_memoria = primeros_disparos({ attack_prior: prior, confidence: 1 });
    expect(con_memoria).toBeGreaterThan(sin_memoria * 4);
    expect(con_memoria).toBeGreaterThan(15);
  });

  test('ataque: con memoria vacía el comportamiento es idéntico al de antes', () => {
    const tablero = create_fixed_player_fleet();
    for (let seed = 1; seed <= 50; seed++) {
      for (const nivel of [1, 2, 3] as const) {
        const a = choose_enemy_shot(tablero, nivel, create_rng(seed));
        const b = choose_enemy_shot(tablero, nivel, create_rng(seed), { attack_prior: Array(100).fill(1), confidence: 0 });
        expect(coord_to_label(b)).toBe(coord_to_label(a));
      }
    }
  });

  test('defensa: la IA esconde sus barcos lejos de donde el jugador suele disparar', () => {
    const calor = Array.from({ length: 100 }, (_, i) => (i % 10 < 5 ? 1 : 0)); // el jugador solo dispara a columnas A-E
    const fraccion_en_zona_segura = (crear: (seed: number) => ReturnType<typeof create_random_fleet>): number => {
      let seguras = 0;
      let total = 0;
      for (let seed = 1; seed <= 60; seed++) {
        for (const barco of crear(seed).ships) {
          for (const c of barco.cells) {
            total++;
            if (c.col >= 5) seguras++;
          }
        }
      }
      return seguras / total;
    };
    const aleatoria = fraccion_en_zona_segura((seed) => create_random_fleet(create_rng(seed)));
    const aprendida = fraccion_en_zona_segura((seed) => create_learned_fleet(create_rng(seed), calor, 1));
    expect(aprendida).toBeGreaterThan(aleatoria + 0.15);
    // la flota aprendida siempre es válida: 5 barcos, 17 casillas sin solaparse
    const flota = create_learned_fleet(create_rng(7), calor, 1);
    expect(flota.ships).toHaveLength(5);
    expect(new Set(flota.ships.flatMap((s) => s.cells.map((c) => `${c.row},${c.col}`))).size).toBe(17);
  });

  test('prior_defensa refleja dónde dispara el jugador', () => {
    const memoria = registrar_partida(crear_memoria_vacia(), partida_ganada());
    const calor = prior_defensa(memoria)!;
    expect(calor[0]).toBe(1); // A1
    expect(calor[99]).toBe(0); // J10 nunca
  });
});
