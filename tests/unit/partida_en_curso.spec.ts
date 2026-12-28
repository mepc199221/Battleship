import { expect, test } from '@playwright/test';
import { apply_enemy_shot, apply_player_shot, create_game } from '../../src/engine/game';
import { create_fixed_fleet, create_fixed_player_fleet } from '../../src/engine/fleet';
import { label_to_coord } from '../../src/engine/board';
import { create_versus } from '../../src/engine/versus';
import { apply_versus_shot } from '../../src/engine/versus';
import {
  caducidad_partida_ms,
  interpretar_partida,
  serializar_partida,
  validar_partida,
  version_partida_en_curso,
  type partida_cpu,
  type partida_guardada,
} from '../../src/services/partida_en_curso';
import type { game_state } from '../../src/engine/types';

function juego_con_disparos(): game_state {
  let g = create_game({ country_name: 'Brasil', difficulty: 2, player_board: create_fixed_player_fleet(), enemy_board: create_fixed_fleet(), rng_seed: 20240601, at: 1000, starting_salvos: 1 });
  for (const celda of ['A1', 'J10']) {
    const r = apply_player_shot(g, label_to_coord(celda)!, 2000);
    if (!r.ok) throw new Error('disparo inválido en el escenario');
    g = r.state;
    if (g.turn === 'enemy') {
      const e = apply_enemy_shot(g, 3000);
      if (!e.ok) throw new Error('disparo enemigo inválido en el escenario');
      g = e.state;
    }
  }
  return g;
}

const ahora = 1_700_000_000_000;

function cpu_batalla(): partida_cpu {
  return { modo: 'cpu', pais: 'Brazil', pantalla: 'battle', flota: create_fixed_player_fleet(), direccion: 'vertical', juego: juego_con_disparos(), ultimos: { player: { row: 0, col: 0 }, enemy: null } };
}

test.describe('Partida en curso: serialización y validación', () => {
  test('ida y vuelta de una batalla CPU conserva tablero, turno, disparos, ráfagas, registro y semilla', () => {
    const original = cpu_batalla();
    const leida = interpretar_partida(serializar_partida(original, ahora), ahora + 1000) as partida_cpu;
    expect(leida).toEqual(original);
    expect(leida.juego?.rng_seed).toBe(original.juego?.rng_seed);
    expect(leida.juego?.log.length).toBeGreaterThan(0);
    expect(leida.juego?.power_ups.salvo).toBe(1);
  }, );

  test('el RNG restaurado sigue siendo determinista: el siguiente disparo enemigo coincide', () => {
    const g = juego_con_disparos();
    const copia = (interpretar_partida(serializar_partida({ ...cpu_batalla(), juego: g }, ahora), ahora) as partida_cpu).juego as game_state;
    const jugador = (s: game_state) => apply_player_shot(s, label_to_coord('B1')!, 5000);
    const a = jugador(g);
    const b = jugador(copia);
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok && a.state.turn === 'enemy' && b.state.turn === 'enemy') {
      const ea = apply_enemy_shot(a.state, 6000);
      const eb = apply_enemy_shot(b.state, 6000);
      expect(ea.ok && eb.ok && ea.result.label === eb.result.label).toBe(true);
    }
  });

  test('despliegue y mapa se guardan sin juego', () => {
    const mapa: partida_guardada = { modo: 'cpu', pais: 'Brazil', pantalla: 'map' };
    expect(interpretar_partida(serializar_partida(mapa, ahora), ahora)).toEqual(mapa);
    const desp: partida_guardada = { modo: 'cpu', pais: 'Brazil', pantalla: 'placement', flota: create_fixed_player_fleet(), direccion: 'horizontal' };
    expect(interpretar_partida(serializar_partida(desp, ahora), ahora)).toEqual(desp);
  });

  test('versus en batalla y historia hacen ida y vuelta', () => {
    const boards = [create_fixed_player_fleet(), create_fixed_player_fleet()];
    let v = create_versus(['Ana', 'Beto'], boards, 1);
    const r = apply_versus_shot(v, 1, 2, label_to_coord('A1')!, 2);
    if (r.ok) v = r.state;
    const versus: partida_guardada = { modo: 'versus', juego: v };
    expect(interpretar_partida(serializar_partida(versus, ahora), ahora)).toEqual(versus);
    const historia: partida_guardada = { modo: 'historia', pais: 'Brazil', ruta_en_curso: true };
    expect(interpretar_partida(serializar_partida(historia, ahora), ahora)).toEqual(historia);
  });

  test('caduca a las 12 h (y justo antes sigue vigente)', () => {
    const texto = serializar_partida(cpu_batalla(), ahora);
    expect(interpretar_partida(texto, ahora + caducidad_partida_ms)).not.toBeNull();
    expect(interpretar_partida(texto, ahora + caducidad_partida_ms + 1)).toBeNull();
  });

  test('JSON corrupto, vacío o de otra versión se ignora sin lanzar', () => {
    expect(interpretar_partida(null, ahora)).toBeNull();
    expect(interpretar_partida('', ahora)).toBeNull();
    expect(interpretar_partida('{no es json', ahora)).toBeNull();
    expect(interpretar_partida('[]', ahora)).toBeNull();
    expect(interpretar_partida('null', ahora)).toBeNull();
    const otra = JSON.stringify({ version: version_partida_en_curso + 1, guardada_en: ahora, partida: cpu_batalla() });
    expect(interpretar_partida(otra, ahora)).toBeNull();
    const sin_fecha = JSON.stringify({ version: version_partida_en_curso, partida: cpu_batalla() });
    expect(interpretar_partida(sin_fecha, ahora)).toBeNull();
  });

  test('una fecha de guardado en el futuro lejano (reloj roto) no se acepta', () => {
    expect(interpretar_partida(serializar_partida(cpu_batalla(), ahora + 10 * 60_000), ahora)).toBeNull();
  });

  test('validación estricta: formas imposibles se rechazan', () => {
    const base = cpu_batalla();
    const clon = () => JSON.parse(JSON.stringify(base)) as partida_cpu;
    const malas: Array<[string, (p: partida_cpu) => void]> = [
      ['fase de victoria', (p) => { (p.juego as { phase: string }).phase = 'victory'; }],
      ['turno inválido', (p) => { (p.juego as { turn: string }).turn = 'nadie'; }],
      ['coordenada fuera de rango', (p) => { p.juego!.player_board.ships[0].cells[0] = { row: 99, col: 0 }; }],
      ['buques solapados', (p) => { p.juego!.enemy_board.ships[1].cells[0] = p.juego!.enemy_board.ships[0].cells[0]; }],
      ['disparo con clave rara', (p) => { (p.juego!.enemy_board.shots as Record<string, string>)['x,y'] = 'hit'; }],
      ['disparo con marca rara', (p) => { (p.juego!.enemy_board.shots as Record<string, string>)['0,0'] = 'sunk'; }],
      ['flota incompleta en batalla', (p) => { p.juego!.player_board.ships.pop(); }],
      ['semilla no entera', (p) => { (p.juego as { rng_seed: number }).rng_seed = 1.5; }],
      ['registro no es lista', (p) => { (p.juego as { log: unknown }).log = 'hola'; }],
      ['ráfagas negativas', (p) => { p.juego!.power_ups.salvo = -1; }],
      ['país vacío', (p) => { p.pais = ''; }],
      ['sin juego en batalla', (p) => { delete p.juego; }],
    ];
    for (const [nombre, tocar] of malas) {
      const p = clon();
      tocar(p);
      expect(validar_partida(p), nombre).toBeNull();
    }
    expect(validar_partida({ modo: 'otro' })).toBeNull();
    expect(validar_partida({ modo: 'versus', juego: { phase: 'battle', players: [] } })).toBeNull();
    expect(validar_partida({ modo: 'historia', pais: 5 })).toBeNull();
  });

  test('lo guardado no lleva datos de cuenta: solo claves de estado de juego', () => {
    const texto = serializar_partida(cpu_batalla(), ahora);
    expect(texto).not.toMatch(/user|email|correo|token|session|password|clave|@/i);
  });
});
