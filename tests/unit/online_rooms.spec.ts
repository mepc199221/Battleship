import { expect, test } from '@playwright/test';
import { coord_to_label, create_empty_board, fire_at, label_to_coord } from '../../src/engine/board';
import { create_fixed_fleet, create_random_fleet } from '../../src/engine/fleet';
import { create_rng } from '../../src/engine/rng';
import { generate_room_code, is_valid_room_code, normalize_room_code, room_code_alphabet } from '../../api/_lib/rooms/codes';
import { resolve_shot, validate_fleet } from '../../api/_lib/rooms/room_engine';
import {
  abandon,
  create_room,
  expire_match,
  heartbeat,
  join_room,
  request_rematch,
  reveal_fleets,
  shoot,
  submit_fleet,
  tick,
  view_for_player,
} from '../../api/_lib/rooms/room_state';
import { build_match_result } from '../../api/_lib/rooms/match_result';
import { disconnect_abandon_ms, inactive_room_ms, turn_limit_ms, type match_state } from '../../api/_lib/rooms/types';
import { battle_room, cells_of, fleet_a, fleet_b, guest, host, must, other, placing_room, t0, to_stored } from './online_helpers';

/* ───────────── Códigos de sala ───────────── */

test.describe('códigos de sala', () => {
  test('formato, alfabeto sin ambiguos y determinismo con la misma semilla', () => {
    const a = generate_room_code(create_rng(7));
    expect(a).toMatch(/^[A-Z2-9]{6}$/);
    expect(a).not.toMatch(/[01OIL]/);
    expect([...a].every((c) => room_code_alphabet.includes(c))).toBe(true);
    expect(generate_room_code(create_rng(7))).toBe(a);
    expect(generate_room_code(create_rng(8))).not.toBe(a);
  });

  test('evita códigos ya existentes y falla si no hay ninguno libre', () => {
    const first = generate_room_code(create_rng(3));
    const second = generate_room_code(create_rng(3), (c) => c === first);
    expect(second).not.toBe(first);
    expect(() => generate_room_code(create_rng(3), () => true, 5)).toThrow();
  });

  test('normaliza y valida', () => {
    expect(normalize_room_code('  abc234 ')).toBe('ABC234');
    expect(normalize_room_code(42)).toBe('');
    expect(is_valid_room_code('abc234')).toBe(true);
    expect(is_valid_room_code('ABC23')).toBe(false);
    expect(is_valid_room_code('ABC23O')).toBe(false);
    expect(is_valid_room_code(null)).toBe(false);
  });

  test('1000 códigos generados son únicos cuando se consulta existencia', () => {
    const rng = create_rng(11);
    const seen = new Set<string>();
    for (let i = 0; i < 1000; i++) seen.add(generate_room_code(rng, (c) => seen.has(c)));
    expect(seen.size).toBe(1000);
  });
});

/* ───────────── Validación de flota ───────────── */

test.describe('validación de flota (2.1)', () => {
  test('acepta la flota fija y 200 flotas aleatorias del motor', () => {
    expect(validate_fleet(fleet_a()).ok).toBe(true);
    for (let seed = 1; seed <= 200; seed++) {
      const fleet = to_stored(create_random_fleet(create_rng(seed)));
      const r = validate_fleet(fleet);
      expect(r.ok, `semilla ${seed}`).toBe(true);
    }
  });

  test('devuelve la flota canónica aunque lleguen casillas desordenadas y buques en otro orden', () => {
    const shuffled = [...fleet_a()].reverse().map((s) => ({ id: s.id, cells: [...s.cells].reverse() }));
    const r = validate_fleet(shuffled);
    expect(r.ok && r.value).toEqual(fleet_a());
  });

  const invalid = (name: string, build: () => unknown) =>
    test(`rechaza: ${name}`, () => {
      const r = validate_fleet(build());
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.code).toBe('invalid_fleet');
    });

  invalid('no es un arreglo', () => ({ ships: fleet_a() }));
  invalid('null', () => null);
  invalid('incompleta (4 buques)', () => fleet_a().slice(0, 4));
  invalid('con buque de más', () => [...fleet_a(), { id: 'destroyer', cells: ['J9', 'J10'] }]);
  invalid('id repetido', () => fleet_a().map((s, i) => (i === 4 ? { ...s, id: 'cruiser' } : s)));
  invalid('id desconocido', () => fleet_a().map((s, i) => (i === 0 ? { ...s, id: 'canoa' } : s)));
  invalid('elemento no objeto', () => [...fleet_a().slice(0, 4), 'destroyer']);
  invalid('tamaño erróneo (portaaviones de 4)', () => fleet_a().map((s) => (s.id === 'carrier' ? { ...s, cells: s.cells.slice(0, 4) } : s)));
  invalid('tamaño erróneo (destructor de 3)', () => fleet_a().map((s) => (s.id === 'destroyer' ? { ...s, cells: ['A9', 'B9', 'C9'] } : s)));
  invalid('solapados', () => fleet_a().map((s) => (s.id === 'destroyer' ? { ...s, cells: ['A1', 'B1'] } : s)));
  invalid('fuera del tablero (columna K)', () => fleet_a().map((s) => (s.id === 'destroyer' ? { ...s, cells: ['J9', 'K9'] } : s)));
  invalid('fuera del tablero (fila 11)', () => fleet_a().map((s) => (s.id === 'destroyer' ? { ...s, cells: ['J10', 'J11'] } : s)));
  invalid('fila 0', () => fleet_a().map((s) => (s.id === 'destroyer' ? { ...s, cells: ['J0', 'J1'] } : s)));
  invalid('diagonal', () => fleet_a().map((s) => (s.id === 'destroyer' ? { ...s, cells: ['G9', 'H10'] } : s)));
  invalid('con hueco', () => fleet_a().map((s) => (s.id === 'destroyer' ? { ...s, cells: ['G9', 'I9'] } : s)));
  invalid('casilla repetida dentro del buque', () => fleet_a().map((s) => (s.id === 'destroyer' ? { ...s, cells: ['G9', 'G9'] } : s)));
  invalid('casillas en minúscula (formato no canónico)', () => fleet_a().map((s) => (s.id === 'destroyer' ? { ...s, cells: ['g9', 'h9'] } : s)));
  invalid('casillas no texto', () => fleet_a().map((s) => (s.id === 'destroyer' ? { ...s, cells: [1, 2] } : s)));
  invalid('cells ausente', () => fleet_a().map((s) => (s.id === 'destroyer' ? { id: 'destroyer' } : s)));
  invalid('buque que se envuelve a la fila siguiente (J9,A10)', () => fleet_a().map((s) => (s.id === 'destroyer' ? { ...s, cells: ['J9', 'A10'] } : s)));

  test('acepta buques en vertical y en los bordes del tablero', () => {
    const edge = fleet_a().map((s) => (s.id === 'destroyer' ? { ...s, cells: ['J9', 'J10'] } : s));
    expect(validate_fleet(edge).ok).toBe(true);
    expect(validate_fleet(fleet_b()).ok).toBe(true);
  });
});

/* ───────────── Resolución de disparos (2.2) ───────────── */

test.describe('resolución de disparos', () => {
  test('resultados idénticos al motor local para la misma secuencia (create_fixed_fleet)', () => {
    const stored = fleet_a();
    let local = create_fixed_fleet();
    const fired: Array<{ n: number; cell: string }> = [];
    const rng = create_rng(5);
    const cells = Array.from({ length: 100 }, (_, i) => coord_to_label({ row: Math.floor(i / 10), col: i % 10 }));
    for (let i = cells.length - 1; i > 0; i--) {
      const j = rng.next_int(i + 1);
      [cells[i], cells[j]] = [cells[j], cells[i]];
    }
    let sunk_total = 0;
    for (const [i, cell] of cells.entries()) {
      const mine = resolve_shot(stored, fired, cell);
      const engine = fire_at(local, label_to_coord(cell)!);
      expect(mine.ok && engine.ok).toBe(true);
      if (!mine.ok || !engine.ok) return;
      local = engine.board;
      expect(mine.value.result).toBe(engine.result.outcome);
      expect(mine.value.cell).toBe(cell);
      if (engine.result.outcome === 'sunk') {
        sunk_total++;
        expect(mine.value.sunk_cells?.sort()).toEqual(engine.result.sunk_cells!.map(coord_to_label).sort());
      }
      if (engine.result.outcome === 'water') expect(mine.value.ship_id).toBeNull();
      else expect(mine.value.ship_id).not.toBeNull();
      expect(mine.value.game_over).toBe(i === 99 || sunk_total === 5);
      fired.push({ n: i + 1, cell });
    }
    expect(sunk_total).toBe(5);
  });

  test('mapea el nombre del buque a su ship_id', () => {
    const r = resolve_shot(fleet_a(), [], 'E1');
    expect(r.ok && r.value.ship_id).toBe('carrier');
    expect(r.ok && r.value.result).toBe('hit');
    const d = resolve_shot(fleet_a(), [{ n: 1, cell: 'A9' }], 'B9');
    expect(d.ok && d.value.ship_id).toBe('destroyer');
    expect(d.ok && d.value.result).toBe('sunk');
  });

  test('casilla repetida e inválida', () => {
    const rep = resolve_shot(fleet_a(), [{ n: 1, cell: 'J10' }], 'J10');
    expect(!rep.ok && rep.error.code).toBe('cell_already_shot');
    for (const bad of ['K1', 'A11', 'A0', '', 'ZZ', 5, null, undefined, 'A1A', '1A']) {
      const r = resolve_shot(fleet_a(), [], bad);
      expect(!r.ok && r.error.code, String(bad)).toBe('invalid_cell');
    }
  });

  test('acepta minúsculas y espacios y devuelve la casilla canónica', () => {
    const r = resolve_shot(fleet_a(), [], ' a1 ');
    expect(r.ok && r.value.cell).toBe('A1');
  });
});

/* ───────────── Crear y unirse ───────────── */

test.describe('crear y unirse', () => {
  test('crear sala: waiting, anfitrión, código válido', () => {
    const m = create_room({ id: 'r', host_id: host, now: t0, rng: create_rng(1) });
    expect(m.room.status).toBe('waiting');
    expect(m.room.host_id).toBe(host);
    expect(m.room.guest_id).toBeNull();
    expect(is_valid_room_code(m.room.code)).toBe(true);
    expect(m.room.shot_count).toBe(0);
  });

  test('invitado entra: placing + player_joined', () => {
    const m = create_room({ id: 'r', host_id: host, now: t0, rng: create_rng(1) });
    const r = must(join_room(m, guest, t0 + 5));
    expect(r.state.room.status).toBe('placing');
    expect(r.state.room.guest_id).toBe(guest);
    expect(r.events).toEqual([{ type: 'player_joined', player_id: guest }]);
  });

  test('sala llena: un tercero recibe room_full y la sala no cambia', () => {
    const m = placing_room();
    const r = join_room(m, 'tercero', t0 + 2_000);
    expect(!r.ok && r.error.code).toBe('room_full');
    expect(r.state).toEqual(m);
  });

  test('el anfitrión no puede unirse a su propia sala', () => {
    const m = create_room({ id: 'r', host_id: host, now: t0, rng: create_rng(1) });
    const r = join_room(m, host, t0 + 1);
    expect(!r.ok && r.error.code).toBe('cannot_join_own_room');
    expect(r.state.room.status).toBe('waiting');
  });

  test('el invitado que reabre el enlace no cambia nada (reconexión)', () => {
    const m = placing_room();
    const r = must(join_room(m, guest, t0 + 9_000));
    expect(r.state).toEqual(m);
    expect(r.events).toEqual([]);
  });

  test('reto: solo el invitado puede unirse', () => {
    const m = create_room({ id: 'r', host_id: host, invited_id: guest, now: t0, rng: create_rng(1) });
    const intruso = join_room(m, 'otro', t0 + 1);
    expect(!intruso.ok && intruso.error.code).toBe('not_invited');
    expect(must(join_room(m, guest, t0 + 1)).state.room.status).toBe('placing');
  });

  test('sala cerrada por inactividad ya no admite jugadores', () => {
    const m = create_room({ id: 'r', host_id: host, now: t0, rng: create_rng(1) });
    const r = join_room(m, guest, t0 + inactive_room_ms + 1);
    expect(!r.ok && r.error.code).toBe('room_closed');
    expect(r.state.room.status).toBe('abandoned');
  });

  test('sala abandonada sin invitado: room_closed', () => {
    const m = must(abandon(create_room({ id: 'r', host_id: host, now: t0, rng: create_rng(1) }), host, t0 + 1)).state;
    const r = join_room(m, guest, t0 + 2);
    expect(!r.ok && r.error.code).toBe('room_closed');
  });
});

/* ───────────── Despliegue y arranque ───────────── */

test.describe('despliegue y arranque', () => {
  test('flota válida: guarda, marca listo y emite player_ready sin posiciones', () => {
    const rng = create_rng(1);
    const r = must(submit_fleet(placing_room(), host, fleet_a(), t0 + 2_000, rng));
    expect(r.state.boards[host]).toEqual(fleet_a());
    expect(r.state.room.status).toBe('placing');
    expect(r.events).toEqual([{ type: 'player_ready', player_id: host }]);
    expect(JSON.stringify(r.events)).not.toMatch(/"cells"|A1|E1/);
  });

  test('flota inválida: invalid_fleet y no guarda', () => {
    const m = placing_room();
    const r = submit_fleet(m, host, fleet_a().slice(0, 3), t0 + 2_000, create_rng(1));
    expect(!r.ok && r.error.code).toBe('invalid_fleet');
    expect(r.state.boards[host]).toBeUndefined();
    expect(r.events).toEqual([]);
  });

  test('fuera de fase: waiting y battle se rechazan sin tocar la flota', () => {
    const waiting = create_room({ id: 'r', host_id: host, now: t0, rng: create_rng(1) });
    const a = submit_fleet(waiting, host, fleet_a(), t0 + 1, create_rng(1));
    expect(!a.ok && a.error.code).toBe('wrong_phase');
    expect(a.state.boards).toEqual({});

    const battle = battle_room();
    const b = submit_fleet(battle, host, fleet_b(), t0 + 20_000, create_rng(1));
    expect(!b.ok && b.error.code).toBe('wrong_phase');
    expect(b.state.boards[host]).toEqual(fleet_a());
  });

  test('un jugador ya listo no puede cambiar su flota', () => {
    const rng = create_rng(1);
    const m = must(submit_fleet(placing_room(), host, fleet_a(), t0 + 2_000, rng)).state;
    const r = submit_fleet(m, host, fleet_b(), t0 + 3_000, rng);
    expect(!r.ok && r.error.code).toBe('already_ready');
    expect(r.state.boards[host]).toEqual(fleet_a());
  });

  test('un ajeno no puede enviar flota', () => {
    const r = submit_fleet(placing_room(), 'intruso', fleet_a(), t0 + 2_000, create_rng(1));
    expect(!r.ok && r.error.code).toBe('not_in_room');
  });

  test('ambos listos: battle, turno sorteado y battle_started con límite de 45 s', () => {
    const rng = create_rng(1);
    let m = must(submit_fleet(placing_room(), host, fleet_a(), t0 + 2_000, rng)).state;
    const r = must(submit_fleet(m, guest, fleet_b(), t0 + 3_000, rng));
    m = r.state;
    expect(m.room.status).toBe('battle');
    expect([host, guest]).toContain(m.room.turn_player_id);
    expect(m.room.turn_deadline).toBe(t0 + 3_000 + turn_limit_ms);
    expect(r.events).toEqual([
      { type: 'player_ready', player_id: guest },
      { type: 'battle_started', turn_player_id: m.room.turn_player_id, turn_deadline: t0 + 3_000 + turn_limit_ms },
    ]);
  });

  test('el sorteo del primer turno es determinista por semilla y reparte a ambos jugadores', () => {
    const firsts = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const a = battle_room(seed).room.turn_player_id!;
      expect(battle_room(seed).room.turn_player_id).toBe(a);
      firsts.add(a);
    }
    expect(firsts).toEqual(new Set([host, guest]));
  });
});

/* ───────────── Disparos y turnos ───────────── */

const first_shooter = (m: match_state): string => m.room.turn_player_id!;

test.describe('disparos y turnos', () => {
  test('agua: guarda, pasa el turno y emite shot_resolved + turn_changed', () => {
    const m = battle_room(1);
    const shooter = first_shooter(m);
    const target_water = shooter === host ? 'A1' : 'A2'; // el anfitrión dispara a fleet_b (A1 vacío); el invitado a fleet_a (A2 vacío)
    const now = t0 + 12_000;
    const r = must(shoot(m, shooter, target_water, now));
    expect(r.state.shots).toHaveLength(1);
    expect(r.state.shots[0]).toMatchObject({ n: 1, shooter_id: shooter, cell: target_water, result: 'water', ship_id: null });
    expect(r.state.room.turn_player_id).toBe(other(shooter));
    expect(r.state.room.turn_deadline).toBe(now + turn_limit_ms);
    expect(r.state.room.shot_count).toBe(1);
    expect(r.events.map((e) => e.type)).toEqual(['shot_resolved', 'turn_changed']);
    expect(r.events[1]).toMatchObject({ reason: 'shot', turn_player_id: other(shooter), turn_deadline: now + turn_limit_ms });
  });

  test('impacto: devuelve el buque y no hunde', () => {
    const m = battle_room(1);
    const shooter = first_shooter(m);
    const cell = shooter === host ? 'J1' : 'A1'; // fleet_b: portaaviones en J1-J5
    const r = must(shoot(m, shooter, cell, t0 + 12_000));
    expect(r.state.shots[0]).toMatchObject({ result: 'hit', ship_id: 'carrier' });
    expect(r.events[0]).toMatchObject({ type: 'shot_resolved', result: 'hit' });
    expect(r.events[0]).not.toHaveProperty('sunk_cells');
  });

  test('hundido: el evento trae las casillas hundidas (públicas)', () => {
    let m = battle_room(1);
    const shooter = first_shooter(m);
    const victim = other(shooter);
    const destroyer = (victim === host ? fleet_a() : fleet_b()).find((s) => s.id === 'destroyer')!;
    const filler = (victim === host ? fleet_b() : fleet_a()).flatMap((s) => s.cells).filter((c) => !cells_of(victim === host ? fleet_a() : fleet_b()).includes(c));
    let now = t0 + 12_000;
    let last = null as ReturnType<typeof must> | null;
    for (const [i, cell] of destroyer.cells.entries()) {
      last = must(shoot(m, shooter, cell, (now += 1_000)));
      m = last.state;
      if (i < destroyer.cells.length - 1) m = must(shoot(m, victim, filler[i] ?? 'J10', (now += 1_000))).state;
    }
    const resolved = last!.events[0];
    expect(resolved).toMatchObject({ result: 'sunk', ship_id: 'destroyer', sunk_cells: destroyer.cells });
  });

  test('fuera de turno: not_your_turn, no guarda ni cambia el turno', () => {
    const m = battle_room(1);
    const wrong = other(first_shooter(m));
    const r = shoot(m, wrong, 'A1', t0 + 12_000);
    expect(!r.ok && r.error.code).toBe('not_your_turn');
    expect(r.state).toEqual(m);
  });

  test('casilla repetida: cell_already_shot, sin gastar turno ni guardar', () => {
    let m = battle_room(1);
    const a = first_shooter(m);
    const b = other(a);
    m = must(shoot(m, a, 'J10', t0 + 12_000)).state; // agua en ambas flotas
    m = must(shoot(m, b, 'J10', t0 + 13_000)).state;
    const r = shoot(m, a, 'J10', t0 + 14_000);
    expect(!r.ok && r.error.code).toBe('cell_already_shot');
    expect(r.state).toEqual(m);
    expect(r.state.room.turn_player_id).toBe(a);
  });

  test('casilla inválida: error y la partida no cambia', () => {
    const m = battle_room(1);
    for (const bad of ['K1', 'A11', 'xx', '', 7, null]) {
      const r = shoot(m, first_shooter(m), bad, t0 + 12_000);
      expect(!r.ok && r.error.code, String(bad)).toBe('invalid_cell');
      expect(r.state).toEqual(m);
    }
  });

  test('disparo antes de iniciar o tras terminar: wrong_phase', () => {
    const p = placing_room();
    const a = shoot(p, host, 'A1', t0 + 2_000);
    expect(!a.ok && a.error.code).toBe('wrong_phase');
    const w = create_room({ id: 'r', host_id: host, now: t0, rng: create_rng(1) });
    const b = shoot(w, host, 'A1', t0 + 1);
    expect(!b.ok && b.error.code).toBe('wrong_phase');
    const done = must(abandon(battle_room(1), host, t0 + 12_000)).state;
    const c = shoot(done, guest, 'A1', t0 + 13_000);
    expect(!c.ok && c.error.code).toBe('wrong_phase');
  });

  test('un ajeno no puede disparar', () => {
    const r = shoot(battle_room(1), 'intruso', 'A1', t0 + 12_000);
    expect(!r.ok && r.error.code).toBe('not_in_room');
  });

  test('números de disparo consecutivos y por jugador', () => {
    let m = battle_room(1);
    let now = t0 + 11_000;
    for (let i = 1; i <= 6; i++) {
      const who = first_shooter(m);
      m = must(shoot(m, who, `J${i}`, (now += 1_000))).state;
      expect(m.shots.map((s) => s.n)).toEqual(Array.from({ length: i }, (_, k) => k + 1));
    }
    expect(m.room.shot_count).toBe(6);
  });

  test('partida completa: último buque hundido → finished, ganador, game_over', () => {
    let m = battle_room(1);
    const a = first_shooter(m);
    const b = other(a);
    const targets = cells_of(b === host ? fleet_a() : fleet_b());
    // el rival dispara solo a agua de la flota de `a`
    const water_for_a = (a === host ? ['A2', 'A4', 'A6', 'A8', 'A10', 'B2', 'B4', 'B6', 'B8', 'B10', 'C2', 'C4', 'C6', 'C8', 'C10', 'D2', 'D4'] : ['A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'B3', 'B4', 'C1', 'C2', 'C3', 'C4', 'D1', 'D2', 'D3', 'D4', 'E1']);
    let now = t0 + 11_000;
    let final = null as ReturnType<typeof must> | null;
    for (const [i, cell] of targets.entries()) {
      final = must(shoot(m, a, cell, (now += 1_000)));
      m = final.state;
      if (i < targets.length - 1) m = must(shoot(m, b, water_for_a[i], (now += 1_000))).state;
    }
    expect(m.room.status).toBe('finished');
    expect(m.room.winner_id).toBe(a);
    expect(m.room.end_reason).toBe('victory');
    expect(m.room.turn_player_id).toBeNull();
    expect(m.room.turn_deadline).toBeNull();
    expect(m.room.finished_at).toBe(now);
    expect(final!.events.map((e) => e.type)).toEqual(['shot_resolved', 'game_over']);
    expect(final!.events[1]).toEqual({ type: 'game_over', winner_id: a, reason: 'victory' });
    // ya no se puede disparar
    const after = shoot(m, b, 'A1', now + 1);
    expect(!after.ok && after.error.code).toBe('wrong_phase');
  });
});

/* ───────────── Tiempo límite de turno ───────────── */

test.describe('tiempo límite de turno', () => {
  const start = t0 + 10_000;

  test('turno agotado: pasa al rival, turn_changed con timeout y nuevo límite', () => {
    const m = battle_room(1);
    const who = first_shooter(m);
    const now = start + turn_limit_ms;
    const r = must(tick(m, now));
    expect(r.state.room.turn_player_id).toBe(other(who));
    expect(r.state.room.turn_deadline).toBe(now + turn_limit_ms);
    expect(r.events).toEqual([{ type: 'turn_changed', turn_player_id: other(who), turn_deadline: now + turn_limit_ms, reason: 'timeout' }]);
    expect(r.state.room.shot_count).toBe(0);
  });

  test('a 44 s no ha vencido y a 45 s sí', () => {
    const m = battle_room(1);
    expect(expire_match(m, start + 44_999).state).toEqual(m);
    expect(expire_match(m, start + 45_000).state.room.turn_player_id).toBe(other(first_shooter(m)));
  });

  test('disparo con el turno vencido: pierde el turno y se rechaza con not_your_turn (y se persiste la pérdida)', () => {
    const m = battle_room(1);
    const who = first_shooter(m);
    const now = start + turn_limit_ms + 1_000;
    const r = shoot(m, who, 'J10', now);
    expect(!r.ok && r.error.code).toBe('not_your_turn');
    expect(r.state.shots).toHaveLength(0);
    expect(r.state.room.turn_player_id).toBe(other(who));
    expect(r.events.map((e) => e.type)).toEqual(['turn_changed']);
  });

  test('disparo dentro del tiempo (a 1 ms del límite) se resuelve', () => {
    const m = battle_room(1);
    const r = must(shoot(m, first_shooter(m), 'J10', start + turn_limit_ms - 1));
    expect(r.state.shots).toHaveLength(1);
  });

  test('tick es idempotente: repetirlo con el mismo reloj no duplica la pérdida de turno', () => {
    const m = battle_room(1);
    const now = start + 60_000;
    const once = must(tick(m, now));
    const twice = must(tick(once.state, now));
    expect(twice.state).toEqual(once.state);
    expect(twice.events).toEqual([]);
  });

  test('el rival tampoco puede disparar mientras no sea su turno', () => {
    const m = battle_room(1);
    const r = shoot(m, other(first_shooter(m)), 'J10', start + 1_000);
    expect(!r.ok && r.error.code).toBe('not_your_turn');
  });
});

/* ───────────── Abandono, desconexión e inactividad ───────────── */

test.describe('abandono, desconexión e inactividad', () => {
  const start = t0 + 10_000;

  test('abandono voluntario en batalla: abandoned, gana el rival, game_over', () => {
    const r = must(abandon(battle_room(1), host, start + 5_000));
    expect(r.state.room.status).toBe('abandoned');
    expect(r.state.room.winner_id).toBe(guest);
    expect(r.state.room.end_reason).toBe('abandon');
    expect(r.events).toEqual([{ type: 'game_over', winner_id: guest, reason: 'abandon' }]);
  });

  test('abandonar dos veces o tras terminar: wrong_phase', () => {
    const done = must(abandon(battle_room(1), host, start + 5_000)).state;
    const again = abandon(done, host, start + 6_000);
    expect(!again.ok && again.error.code).toBe('wrong_phase');
    expect(again.state).toEqual(done);
  });

  test('abandonar antes de la batalla cierra la sala sin ganador', () => {
    const r = must(abandon(placing_room(), guest, t0 + 5_000));
    expect(r.state.room.status).toBe('abandoned');
    expect(r.state.room.winner_id).toBeNull();
    expect(build_match_result(r.state)).toBeNull();
  });

  test('un ajeno no puede abandonar', () => {
    const r = abandon(battle_room(1), 'intruso', start);
    expect(!r.ok && r.error.code).toBe('not_in_room');
  });

  test('más de 2 min sin latido: la sala pasa a abandoned y gana el rival (timeout_abandon)', () => {
    let m = battle_room(1);
    m = must(heartbeat(m, host, start + 100_000)).state; // el invitado no manda latidos desde start
    const now = start + disconnect_abandon_ms + 1;
    const r = must(tick(m, now));
    expect(r.state.room.status).toBe('abandoned');
    expect(r.state.room.winner_id).toBe(host);
    expect(r.state.room.end_reason).toBe('timeout_abandon');
    expect(r.events).toEqual([{ type: 'game_over', winner_id: host, reason: 'timeout_abandon' }]);
  });

  test('exactamente 2 min no es «más de 2 minutos»; con latido a tiempo la partida continúa', () => {
    let m = battle_room(1);
    m = must(heartbeat(m, host, start + 119_000)).state;
    expect(expire_match(m, start + disconnect_abandon_ms).state.room.status).toBe('battle');
    // el invitado vuelve a 1:59: sin penalización
    m = must(heartbeat(m, guest, start + 119_000)).state;
    const later = must(tick(m, start + 150_000));
    expect(later.state.room.status).toBe('battle');
  });

  test('reconexión antes de 2 min: se pierde el turno por tiempo pero no la partida', () => {
    let m = battle_room(1);
    m = must(heartbeat(m, host, start + 60_000)).state;
    m = must(heartbeat(m, guest, start + 60_000)).state;
    const r = must(tick(m, start + 100_000));
    expect(r.state.room.status).toBe('battle');
  });

  test('si ambos están caídos pierde quien lleva más tiempo sin latido', () => {
    let m = battle_room(1);
    m = must(heartbeat(m, guest, start + 10_000)).state;
    const r = must(tick(m, start + 200_000));
    expect(r.state.room.winner_id).toBe(guest); // el anfitrión llevaba más tiempo callado
  });

  test('un latido tardío tras el abandono no lo revierte', () => {
    const m = battle_room(1);
    const r = must(heartbeat(m, host, start + 300_000)); // el invitado ya estaba fuera: el latido del host dispara el cierre
    expect(r.state.room.status).toBe('abandoned');
    const late = must(heartbeat(r.state, guest, start + 301_000));
    expect(late.state.room.status).toBe('abandoned');
    expect(late.state.room.winner_id).toBe(r.state.room.winner_id);
  });

  test('el latido actualiza la marca del jugador y rechaza ajenos', () => {
    const m = battle_room(1);
    expect(must(heartbeat(m, host, start + 20_000)).state.room.host_seen_at).toBe(start + 20_000);
    expect(must(heartbeat(m, guest, start + 20_000)).state.room.guest_seen_at).toBe(start + 20_000);
    const r = heartbeat(m, 'intruso', start);
    expect(!r.ok && r.error.code).toBe('not_in_room');
  });

  test('sala en waiting inactiva más de 30 min: abandoned; a 30 min exactos sigue abierta', () => {
    const m = create_room({ id: 'r', host_id: host, now: t0, rng: create_rng(1) });
    expect(expire_match(m, t0 + inactive_room_ms).state.room.status).toBe('waiting');
    const r = must(tick(m, t0 + inactive_room_ms + 1));
    expect(r.state.room.status).toBe('abandoned');
    expect(r.state.room.end_reason).toBe('inactive');
    expect(r.state.room.winner_id).toBeNull();
    expect(r.events).toEqual([{ type: 'game_over', winner_id: null, reason: 'inactive' }]);
  });

  test('sala en placing inactiva: abandoned; la actividad reinicia el contador', () => {
    const p = placing_room(); // actividad en t0+1000
    const rng = create_rng(1);
    const active = must(submit_fleet(p, host, fleet_a(), t0 + 20 * 60_000, rng)).state;
    expect(expire_match(active, t0 + 40 * 60_000).state.room.status).toBe('placing');
    expect(expire_match(p, t0 + 40 * 60_000).state.room.status).toBe('abandoned');
  });

  test('expire_match es idempotente en todas las ramas', () => {
    const cases: match_state[] = [
      create_room({ id: 'r', host_id: host, now: t0, rng: create_rng(1) }),
      placing_room(),
      battle_room(1),
      must(abandon(battle_room(1), host, start)).state,
    ];
    for (const m of cases) {
      const a = expire_match(m, t0 + 10 * 3_600_000);
      const b = expire_match(a.state, t0 + 10 * 3_600_000);
      // la segunda aplicación solo puede encadenar la pérdida de turno de la batalla; nunca duplicar el cierre
      expect(b.state.room.status).toBe(a.state.room.status);
      expect(b.state.room.winner_id).toBe(a.state.room.winner_id);
      expect(b.events.filter((e) => e.type === 'game_over')).toEqual([]);
    }
  });
});

/* ───────────── Revancha ───────────── */

function finished_room(): match_state {
  let m = battle_room(1);
  const a = first_shooter(m);
  const b = other(a);
  const targets = cells_of(b === host ? fleet_a() : fleet_b());
  const safe = a === host ? ['A2', 'A4', 'A6', 'A8', 'A10', 'B2', 'B4', 'B6', 'B8', 'B10', 'C2', 'C4', 'C6', 'C8', 'C10', 'D2', 'D4'] : ['A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'B3', 'B4', 'C1', 'C2', 'C3', 'C4', 'D1', 'D2', 'D3', 'D4', 'E1'];
  let now = t0 + 11_000;
  for (const [i, cell] of targets.entries()) {
    m = must(shoot(m, a, cell, (now += 1_000))).state;
    if (i < targets.length - 1) m = must(shoot(m, b, safe[i], (now += 1_000))).state;
  }
  return m;
}

test.describe('revancha', () => {
  const p = (id = 'room-2') => ({ new_room_id: id, now: t0 + 900_000, rng: create_rng(99) });

  test('solo uno pide revancha: no se crea sala y se registra la petición', () => {
    const m = finished_room();
    const r = must(request_rematch(m, host, p()));
    expect(r.created).toBeUndefined();
    expect(r.state.room.host_rematch).toBe(true);
    expect(r.state.room.guest_rematch).toBe(false);
    expect(r.events).toEqual([{ type: 'rematch_requested', player_id: host }]);
    const view = view_for_player(r.state, guest, t0 + 900_000);
    expect(view.ok && view.value.rematch).toEqual({ you: false, opponent: true, code: null });
  });

  test('pedirla dos veces el mismo jugador no cambia nada', () => {
    const once = must(request_rematch(finished_room(), host, p())).state;
    const twice = must(request_rematch(once, host, p()));
    expect(twice.state).toEqual(once);
    expect(twice.events).toEqual([]);
  });

  test('ambos aceptan: sala nueva en placing con los mismos jugadores y código distinto', () => {
    let m = finished_room();
    m = must(request_rematch(m, host, p())).state;
    const r = must(request_rematch(m, guest, p()));
    const created = r.created!;
    expect(created.room.status).toBe('placing');
    expect(created.room.host_id).toBe(host);
    expect(created.room.guest_id).toBe(guest);
    expect(created.room.id).toBe('room-2');
    expect(created.room.code).not.toBe(m.room.code);
    expect(created.boards).toEqual({});
    expect(created.shots).toEqual([]);
    expect(r.state.room.rematch_code).toBe(created.room.code);
    expect(r.events).toContainEqual({ type: 'rematch_created', code: created.room.code });
    // un nuevo clic no crea otra sala
    const again = must(request_rematch(r.state, host, p('room-3')));
    expect(again.created).toBeUndefined();
  });

  test('la sala de revancha es jugable de principio a fin', () => {
    let m = must(request_rematch(finished_room(), host, p())).state;
    const created = must(request_rematch(m, guest, p())).created!;
    const rng = create_rng(4);
    let n = must(submit_fleet(created, host, fleet_a(), t0 + 1_000_000, rng)).state;
    n = must(submit_fleet(n, guest, fleet_b(), t0 + 1_001_000, rng)).state;
    expect(n.room.status).toBe('battle');
    m = n;
  });

  test('revancha fuera de fase o por ajeno se rechaza', () => {
    const a = request_rematch(battle_room(1), host, p());
    expect(!a.ok && a.error.code).toBe('wrong_phase');
    const b = request_rematch(finished_room(), 'intruso', p());
    expect(!b.ok && b.error.code).toBe('not_in_room');
    const abandoned = must(abandon(battle_room(1), host, t0 + 12_000)).state;
    const c = request_rematch(abandoned, guest, p());
    expect(!c.ok && c.error.code).toBe('wrong_phase');
  });

  test('registro del resultado: una partida por sala, la revancha genera otro', () => {
    const m = finished_room();
    const res = build_match_result(m)!;
    expect(res).toMatchObject({ room_id: 'room-1', winner_id: m.room.winner_id });
    expect(res.winner_hits).toBe(17);
    expect(res.winner_shots).toBe(17);
    expect(res.loser_shots).toBe(16);
    expect(res.loser_hits).toBe(0);
    expect(res.finished_at).toBe(m.room.finished_at);
    expect(build_match_result(battle_room(1))).toBeNull();
  });

  test('el abandono registra la derrota del que abandona con los disparos hechos', () => {
    let m = battle_room(1);
    const a = first_shooter(m);
    m = must(shoot(m, a, 'J1', t0 + 12_000)).state;
    m = must(abandon(m, a, t0 + 13_000)).state;
    const res = build_match_result(m)!;
    expect(res.loser_id).toBe(a);
    expect(res.winner_id).toBe(other(a));
    expect(res.loser_shots).toBe(1);
    expect(res.winner_shots).toBe(0);
  });
});

/* ───────────── Vistas y secreto ───────────── */

test.describe('estado visible y secreto de las flotas', () => {
  test('cada jugador ve su flota completa y del rival solo resultados', () => {
    let m = battle_room(1);
    const a = first_shooter(m);
    const b = other(a);
    const a_target_hit = b === host ? 'E1' : 'J1';
    m = must(shoot(m, a, a_target_hit, t0 + 12_000)).state; // impacto
    const va = view_for_player(m, a, t0 + 12_000);
    const vb = view_for_player(m, b, t0 + 12_000);
    expect(va.ok && vb.ok).toBe(true);
    if (!va.ok || !vb.ok) return;
    expect(va.value.own_fleet).toEqual(a === host ? fleet_a() : fleet_b());
    expect(va.value.shots_fired).toEqual([{ n: 1, cell: a_target_hit, result: 'hit', ship_id: 'carrier' }]);
    expect(vb.value.shots_received).toEqual(va.value.shots_fired);
    expect(vb.value.shots_fired).toEqual([]);
    // no existe ninguna propiedad con las casillas de la flota del rival
    const rival_cells = cells_of(b === host ? fleet_a() : fleet_b()).filter((c) => c !== a_target_hit);
    const text = JSON.stringify(va.value);
    for (const c of rival_cells) expect(text, `no debe filtrar ${c}`).not.toContain(`"${c}"`);
    expect(va.value.sunk_enemy).toEqual([]);
  });

  test('buques hundidos del rival son visibles con sus casillas', () => {
    let m = battle_room(1);
    const a = first_shooter(m);
    const b = other(a);
    const destroyer = (b === host ? fleet_a() : fleet_b()).find((s) => s.id === 'destroyer')!;
    m = must(shoot(m, a, destroyer.cells[0], t0 + 12_000)).state;
    m = must(shoot(m, b, 'J10', t0 + 13_000)).state;
    m = must(shoot(m, a, destroyer.cells[1], t0 + 14_000)).state;
    const v = view_for_player(m, a, t0 + 14_000);
    expect(v.ok && v.value.sunk_enemy).toEqual([{ ship_id: 'destroyer', cells: destroyer.cells }]);
  });

  test('un usuario ajeno recibe room_full y ningún dato', () => {
    const r = view_for_player(battle_room(1), 'intruso', t0 + 11_000);
    expect(!r.ok && r.error.code).toBe('room_full');
  });

  test('en despliegue: recupera su flota si estaba lista o null si no; ve si el rival está listo', () => {
    const rng = create_rng(1);
    const m = must(submit_fleet(placing_room(), host, fleet_a(), t0 + 2_000, rng)).state;
    const vh = view_for_player(m, host, t0 + 3_000);
    const vg = view_for_player(m, guest, t0 + 3_000);
    expect(vh.ok && vh.value.own_fleet).toEqual(fleet_a());
    expect(vh.ok && vh.value.you_ready).toBe(true);
    expect(vg.ok && vg.value.own_fleet).toBeNull();
    expect(vg.ok && vg.value.opponent_ready).toBe(true);
    expect(vg.ok && vg.value.you_ready).toBe(false);
    expect(JSON.stringify(vg)).not.toContain('"A1"');
  });

  test('cuenta atrás de «Rival desconectado» y reconexión', () => {
    const m = battle_room(1); // vistos en t0+10_000
    const v1 = view_for_player(m, host, t0 + 10_000 + 20_000);
    expect(v1.ok && v1.value.opponent_disconnected).toBe(false);
    const v2 = view_for_player(m, host, t0 + 10_000 + 60_000);
    expect(v2.ok && v2.value.opponent_disconnected).toBe(true);
    expect(v2.ok && v2.value.opponent_abandon_in_s).toBe(60);
    const back = must(heartbeat(m, guest, t0 + 10_000 + 61_000)).state;
    const v3 = view_for_player(back, host, t0 + 10_000 + 62_000);
    expect(v3.ok && v3.value.opponent_disconnected).toBe(false);
    expect(v3.ok && v3.value.opponent_abandon_in_s).toBeNull();
  });

  test('las flotas completas solo se revelan tras game_over y a participantes', () => {
    const live = battle_room(1);
    const a = reveal_fleets(live, host);
    expect(!a.ok && a.error.code).toBe('game_not_over');
    const done = finished_room();
    const b = reveal_fleets(done, host);
    expect(b.ok && b.value).toEqual({ own: fleet_a(), opponent: fleet_b() });
    const c = reveal_fleets(done, 'intruso');
    expect(!c.ok && c.error.code).toBe('not_in_room');
    const aban = must(abandon(battle_room(1), host, t0 + 12_000)).state;
    expect(reveal_fleets(aban, guest).ok).toBe(true);
  });

  test('los eventos públicos nunca incluyen casillas de buques sanos', () => {
    const rng = create_rng(1);
    let m = placing_room();
    const all: unknown[] = [];
    let r = must(submit_fleet(m, host, fleet_a(), t0 + 2_000, rng));
    all.push(...r.events);
    r = must(submit_fleet(r.state, guest, fleet_b(), t0 + 3_000, rng));
    all.push(...r.events);
    m = r.state;
    const a = first_shooter(m);
    r = must(shoot(m, a, a === host ? 'J1' : 'E1', t0 + 4_000));
    all.push(...r.events);
    r = must(abandon(r.state, a, t0 + 5_000));
    all.push(...r.events);
    const text = JSON.stringify(all);
    // solo aparece la casilla disparada (pública); ninguna otra de las flotas
    const forbidden = [...cells_of(fleet_a()), ...cells_of(fleet_b())].filter((c) => c !== 'J1' && c !== 'E1');
    for (const c of forbidden) expect(text).not.toContain(`"${c}"`);
    expect(text).not.toContain('"ships"');
    expect(text).not.toContain('"boards"');
  });

  test('un tablero vacío del motor no se filtra: la flota guardada coincide con la validada', () => {
    expect(create_empty_board().ships).toEqual([]);
    expect(to_stored(create_fixed_fleet())).toEqual(fleet_a());
  });
});
