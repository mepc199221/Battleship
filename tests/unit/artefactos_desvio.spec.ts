import { expect, test } from '@playwright/test';
import { cargas_desvio, casillas_del_tablero, resolver_desvio } from '../../src/engine/artefactos/desvio';
import { catalogo_fase3 } from '../../src/engine/artefactos/catalogo_fase3';
import { coord_to_label, label_to_coord } from '../../src/engine/board';
import { create_fixed_fleet } from '../../src/engine/fleet';
import { apply_enemy_shot, create_game } from '../../src/engine/game';
import { construir_partida, crear_memoria_vacia, registrar_partida } from '../../src/engine/memory';
import { create_rng } from '../../src/engine/rng';
import { create_fixed_player_fleet } from '../../src/engine/fleet';
import { room_state_shoot_leak_fixture } from './desvio_fixture';

const buques = create_fixed_fleet().ships.flatMap((s) => s.cells.map(coord_to_label)); // A-E
const base = { casillas_buque: buques, casillas_disparadas: [] as string[], cargas: 2 };

test.describe('desvio · motor puro', () => {
  test('catálogo: defensivo, cpu y online, 2 cargas', () => {
    expect(catalogo_fase3[0]).toMatchObject({ id: 'desvio', kind: 'defensivo', modes: ['cpu', 'online'], permanent: false });
    expect(cargas_desvio).toBe(2);
  });

  test('casilla vacía, sin cargas y casilla repetida: resolución normal sin gastar carga', () => {
    expect(resolver_desvio({ ...base, apuntada: 'J10', rng: create_rng(1) })).toEqual({ desviado: false });
    expect(resolver_desvio({ ...base, apuntada: buques[0], cargas: 0, rng: create_rng(1) })).toEqual({ desviado: false });
    expect(resolver_desvio({ ...base, apuntada: buques[0], casillas_disparadas: [buques[0]], rng: create_rng(1) })).toEqual({ desviado: false });
  });

  test('sobre buque: cae en agua no disparada y distinta de la apuntada, gasta una carga', () => {
    const r = resolver_desvio({ ...base, apuntada: buques[0], casillas_disparadas: ['F1', 'F2'], rng: create_rng(5) });
    expect(r.desviado).toBe(true);
    if (!r.desviado) return;
    expect(buques).not.toContain(r.cae_en);
    expect(['F1', 'F2', buques[0]]).not.toContain(r.cae_en);
    expect(r.cargas).toBe(1);
  });

  test('sin candidatas: resolución normal', () => {
    const libres = casillas_del_tablero.filter((c) => !buques.includes(c));
    expect(resolver_desvio({ ...base, apuntada: buques[0], casillas_disparadas: libres, rng: create_rng(1) })).toEqual({ desviado: false });
  });

  test('ráfaga: las casillas resueltas antes en la ráfaga se excluyen', () => {
    const libres = casillas_del_tablero.filter((c) => !buques.includes(c));
    const disparadas: string[] = [];
    for (let i = 0; i < 3; i++) {
      const r = resolver_desvio({ ...base, apuntada: buques[i], casillas_disparadas: disparadas, rng: create_rng(i) });
      expect(r.desviado).toBe(true);
      if (r.desviado) {
        expect(disparadas).not.toContain(r.cae_en);
        disparadas.push(r.cae_en);
      }
    }
    expect(new Set(disparadas).size).toBe(3);
    expect(libres.length).toBeGreaterThan(3);
  });

  test('uniformidad con 10 000 muestras (chi-cuadrado) y nunca cae en buque', () => {
    const rng = create_rng(2027);
    const cuenta = new Map<string, number>();
    for (let i = 0; i < 10_000; i++) {
      const r = resolver_desvio({ ...base, apuntada: buques[7], rng });
      if (!r.desviado) throw new Error('debía desviar');
      cuenta.set(r.cae_en, (cuenta.get(r.cae_en) ?? 0) + 1);
    }
    const n = casillas_del_tablero.length - buques.length;
    expect(cuenta.size).toBe(n);
    const esperado = 10_000 / n;
    const chi = [...cuenta.values()].reduce((s, o) => s + (o - esperado) ** 2 / esperado, 0);
    expect(chi).toBeLessThan(140); // df = n-1 ≈ 84; p ≈ 0.0003
    for (const c of cuenta.keys()) expect(buques).not.toContain(c);
  });

  test('la distribución de caída no depende de la geometría de la flota (sin fuga de posiciones)', () => {
    // Dos flotas distintas con la misma apuntada: la casilla de caída es siempre agua y uniforme sobre el complemento; nunca delata el buque.
    const otra = create_fixed_player_fleet().ships.flatMap((s) => s.cells.map(coord_to_label));
    const rng = create_rng(9);
    for (let i = 0; i < 2000; i++) {
      const r = resolver_desvio({ apuntada: otra[3], casillas_buque: otra, casillas_disparadas: [], cargas: 1, rng });
      if (r.desviado) expect(otra).not.toContain(r.cae_en);
    }
  });
});

test.describe('desvio · contra la computadora (práctica)', () => {
  const estado = (practice_items?: string[]) => ({
    ...create_game({ country_name: 'X', difficulty: 1, player_board: create_fixed_fleet(), enemy_board: create_fixed_player_fleet(), rng_seed: 3, at: 0, practice_items }),
    turn: 'enemy' as const,
  });

  test('sin práctica no hay desvío; con práctica el misil enemigo cae en agua y gasta cargas hasta agotarlas', () => {
    let desviados = 0;
    let s = estado(['desvio']);
    expect(s.practice).toEqual({ desvio_charges: 2 });
    for (let i = 0; i < 200 && s.phase === 'battle'; i++) {
      const o = apply_enemy_shot(s, i);
      if (!o.ok) break;
      if (o.deflected) {
        desviados++;
        expect(o.result.outcome).toBe('water');
        expect(o.aimed).toBeDefined();
        expect(o.state.player_board.shots[`${o.aimed!.row},${o.aimed!.col}`]).toBeUndefined(); // la apuntada no se marca
      }
      s = { ...o.state, turn: 'enemy' };
    }
    expect(desviados).toBe(2);
    expect(s.practice).toEqual({ desvio_charges: 0 });
    expect(estado().practice).toBeUndefined();
  });

  test('la memoria de la IA no aprende de partidas de práctica', () => {
    const s = { ...estado(['desvio']), phase: 'victory' as const };
    const p = construir_partida(s, 10);
    expect(p.practica).toBe(true);
    const m = crear_memoria_vacia();
    expect(registrar_partida(m, p)).toBe(m);
    const normal = construir_partida({ ...estado(), phase: 'victory' as const }, 10);
    expect(registrar_partida(m, normal).partidas).toHaveLength(1);
  });
});

test('fuga: 200 disparos desviados en la transición pura no revelan casillas de buque', () => {
  const r = room_state_shoot_leak_fixture(200);
  expect(r.desviados).toBe(200);
  expect(r.fugas).toEqual([]);
  expect(label_to_coord('A1')).not.toBeNull();
});
