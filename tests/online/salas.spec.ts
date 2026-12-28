import { expect, test } from '@playwright/test';
import { expire_match } from '../../api/_lib/rooms/room_state';
import { almacen_por_rpc } from '../../api/_lib/rooms/almacen';
import { cells_of, fleet_a, fleet_b } from '../unit/online_helpers';
import { aplicar_migraciones, comprobar_rls_activo, como, error_de } from './harness';
import { ana, barrer, jwt, beto, caro, montar_salas, t0, type entorno_salas } from './salas_dobles';

const cuenta = async (e: entorno_salas, sql: string): Promise<number> => (await e.db.query<{ n: number }>(`select count(*)::int as n from ${sql}`)).rows[0].n;

async function sala_en_juego(e: entorno_salas): Promise<string> {
  const { cuerpo } = await e.llamar('create', ana);
  const code = cuerpo.code as string;
  await e.llamar('join', beto, { code });
  await e.llamar('ready', ana, { code, ships: fleet_a() });
  await e.llamar('ready', beto, { code, ships: fleet_b() });
  return code;
}

async function sala_en_colocacion(e: entorno_salas): Promise<string> {
  const { cuerpo } = await e.llamar('create', ana);
  await e.llamar('join', beto, { code: cuerpo.code });
  return cuerpo.code;
}

async function turno_de(e: entorno_salas, code: string): Promise<string> {
  const r = await e.llamar('state', ana, undefined, { code });
  return r.cuerpo.turn_player_id;
}

/** Ana acierta siempre; Beto falla en F1, F2, … (la flota de Ana ocupa solo A-E). Devuelve las respuestas de disparo. */
async function jugar_hasta_el_final(e: entorno_salas, code: string) {
  const objetivos = cells_of(fleet_b());
  let i_ana = 0;
  let i_beto = 0;
  const respuestas: Array<{ quien: string; cuerpo: any }> = [];
  for (let paso = 0; paso < 80; paso++) {
    const turno = await turno_de(e, code);
    const quien = turno;
    const cell = quien === ana ? objetivos[i_ana++] : `${'FGHIJ'[Math.floor(i_beto / 10)]}${(i_beto++ % 10) + 1}`;
    const r = await e.llamar('shoot', quien, { code, cell });
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
    respuestas.push({ quien, cuerpo: r.cuerpo });
    if (r.cuerpo.game_over) break;
  }
  return respuestas;
}

test.describe('salas: migración 0005', () => {
  test('aplica en limpio, es idempotente y todas las tablas tienen RLS', async () => {
    const e = await montar_salas();
    expect(await error_de(() => aplicar_migraciones(e.db))).toBeNull();
    expect(await comprobar_rls_activo(e.db)).toBeNull();
    await e.db.close();
  });

  test('restricciones: n duplicado, código duplicado, un tablero por jugador y sala, casilla repetida', async () => {
    const e = await montar_salas();
    const code = await sala_en_juego(e);
    const id = (await e.db.query<{ id: string }>(`select id from public.rooms where code = '${code}'`)).rows[0].id;
    const dup_n = await error_de(() => e.db.exec(`insert into public.room_shots (room_id, n, shooter_id, cell, result) values ('${id}', 1, '${ana}', 'J9', 'water'), ('${id}', 1, '${beto}', 'J8', 'water')`));
    expect(dup_n).toMatch(/room_shots_n_unico/);
    const dup_cell = await error_de(() => e.db.exec(`insert into public.room_shots (room_id, n, shooter_id, cell, result) values ('${id}', 1, '${ana}', 'J9', 'water'), ('${id}', 2, '${ana}', 'J9', 'water')`));
    expect(dup_cell).toMatch(/room_shots_casilla_unica/);
    expect(await error_de(() => e.db.exec(`insert into public.room_boards (room_id, player_id, ships) values ('${id}', '${ana}', '[]')`))).toMatch(/room_boards_pkey|duplicate/);
    expect(await error_de(() => e.db.exec(`insert into public.rooms (code, host_id) values ('${code}', '${caro}')`))).toMatch(/rooms_code_key/);
    expect(await error_de(() => e.db.exec(`insert into public.room_shots (room_id, n, shooter_id, cell, result) values ('${id}', 1, '${ana}', 'K1', 'water')`))).toMatch(/cell_formato/);
    await e.db.close();
  });
});

test.describe('salas: flujo y escenarios negativos por API', () => {
  test('flujo completo: crear, unirse, listo, disparar hasta ganar; guarda match_results', async () => {
    const e = await montar_salas();
    const code = await sala_en_juego(e);
    const estado = await e.llamar('state', ana, undefined, { code });
    expect(estado.cuerpo.status).toBe('battle');
    const rs = await jugar_hasta_el_final(e, code);
    const ultimo = rs[rs.length - 1];
    expect(ultimo.quien).toBe(ana);
    expect(ultimo.cuerpo).toMatchObject({ game_over: true, winner_id: ana, result: 'sunk' });
    const mr = (await e.db.query<any>(`select * from public.match_results`)).rows;
    expect(mr).toHaveLength(1);
    expect(mr[0]).toMatchObject({ winner_id: ana, loser_id: beto, winner_shots: 17, winner_hits: 17, loser_hits: 0 });
    expect(await cuenta(e, 'public.room_shots')).toBe(mr[0].winner_shots + mr[0].loser_shots);
    // Tras game_over ambos pueden ver la flota completa del rival; antes no.
    const final = await e.llamar('state', beto, undefined, { code });
    expect(final.cuerpo.status).toBe('finished');
    expect(final.cuerpo.fleets.opponent).toEqual(fleet_a());
    await e.db.close();
  });

  test('crear sin sesión o con token inválido o caducado: error de autenticación y nada guardado', async () => {
    const e = await montar_salas();
    expect((await e.llamar('create', null)).estado).toBe(401);
    for (const raw of ['Bearer a.b.c', `Bearer ${jwt(ana, 1)}`, 'Basic xyz', `Bearer ${jwt(ana)}x`]) {
      const r = await e.llamar('create', `raw:${raw}`);
      expect([r.estado, r.cuerpo.error.code]).toEqual([401, 'invalid_token']);
    }
    expect((await e.llamar('join', 'raw:Bearer a.b.c', { code: 'ABCDEF' })).estado).toBe(401);
    expect(await cuenta(e, 'public.rooms')).toBe(0);
    await e.db.close();
  });

  test('sala llena, código inexistente, propio anfitrión', async () => {
    const e = await montar_salas();
    const code = await sala_en_colocacion(e);
    const llena = await e.llamar('join', caro, { code });
    expect([llena.estado, llena.cuerpo.error.code]).toEqual([409, 'room_full']);
    expect((await e.llamar('join', ana, { code })).cuerpo.error.code).toBe('cannot_join_own_room');
    const no = await e.llamar('join', caro, { code: 'ZZZZZZ' });
    expect([no.estado, no.cuerpo.error.code]).toEqual([404, 'room_not_found']);
    expect((await e.llamar('join', caro, { code: 'abc' })).cuerpo.error.code).toBe('room_not_found');
    const row = (await e.db.query<any>(`select guest_id, status from public.rooms`)).rows[0];
    expect(row).toMatchObject({ guest_id: beto, status: 'placing' });
    await e.db.close();
  });

  test('flota inválida y fuera de fase: se rechaza y no se guarda nada', async () => {
    const e = await montar_salas();
    const { cuerpo } = await e.llamar('create', ana);
    const code = cuerpo.code as string;
    expect((await e.llamar('ready', ana, { code, ships: fleet_a() })).cuerpo.error.code).toBe('wrong_phase');
    await e.llamar('join', beto, { code });
    const solapada = fleet_a().map((s, i) => (i === 1 ? { ...s, cells: fleet_a()[0].cells.slice(0, 4) } : s));
    for (const ships of [[], 'x', solapada, fleet_a().slice(1)]) {
      const r = await e.llamar('ready', ana, { code, ships });
      expect([r.estado, r.cuerpo.error.code]).toEqual([400, 'invalid_fleet']);
    }
    expect(await cuenta(e, 'public.room_boards')).toBe(0);
    expect((await e.llamar('ready', ana, { code, ships: fleet_a() })).estado).toBe(200);
    expect((await e.llamar('ready', ana, { code, ships: fleet_a() })).cuerpo.error.code).toBe('already_ready');
    await e.db.close();
  });

  test('disparo fuera de turno, repetido, inválido y de ajeno; no se guarda nada', async () => {
    const e = await montar_salas();
    const code = await sala_en_juego(e);
    const turno = await turno_de(e, code);
    const otro = turno === ana ? beto : ana;
    const f = await e.llamar('shoot', otro, { code, cell: 'A1' });
    expect([f.estado, f.cuerpo.error.code]).toEqual([409, 'not_your_turn']);
    expect(await cuenta(e, 'public.room_shots')).toBe(0);
    expect((await e.llamar('shoot', turno, { code, cell: 'Z9' })).cuerpo.error.code).toBe('invalid_cell');
    expect((await e.llamar('shoot', caro, { code, cell: 'A1' })).cuerpo.error.code).toBe('not_in_room');
    expect((await e.llamar('shoot', turno, { code, cell: 'F1' })).estado).toBe(200);
    // el otro dispara y vuelve el turno al primero, que repite casilla
    expect((await e.llamar('shoot', otro, { code, cell: 'A9' })).estado).toBe(200);
    const rep = await e.llamar('shoot', turno, { code, cell: 'F1' });
    expect([rep.estado, rep.cuerpo.error.code]).toEqual([409, 'cell_already_shot']);
    expect(await cuenta(e, 'public.room_shots')).toBe(2);
    await e.db.close();
  });

  test('el tablero del rival no aparece en ninguna respuesta ni evento antes de game_over', async () => {
    const e = await montar_salas();
    const code = await sala_en_juego(e);
    const turno = await turno_de(e, code);
    const otro = turno === ana ? beto : ana;
    const flota_rival = otro === beto ? fleet_b() : fleet_a();
    const flota_propia = otro === beto ? fleet_a() : fleet_b();
    const acierto = flota_rival[0].cells[0];
    // turno acierta una casilla; otro dispara a una casilla sin buque del turno.
    const agua_otro = [...'ABCDEFGHIJ'].flatMap((l) => [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `${l}${n}`)).find((c) => !cells_of(flota_propia).includes(c))!;
    const respuestas: unknown[] = [];
    respuestas.push((await e.llamar('shoot', turno, { code, cell: acierto })).cuerpo);
    respuestas.push((await e.llamar('shoot', otro, { code, cell: agua_otro })).cuerpo);
    for (const q of [ana, beto]) respuestas.push((await e.llamar('state', q, undefined, { code })).cuerpo);
    for (const r of respuestas) {
      expect(r).not.toHaveProperty('boards');
      expect(r).not.toHaveProperty('fleets');
    }
    const vista_turno = (await e.llamar('state', turno, undefined, { code })).cuerpo;
    expect(vista_turno.opponent_ready).toBe(true);
    // Del rival solo se ve lo disparado: las demás casillas de su flota no aparecen en lo que recibe quien dispara.
    const lo_que_ve_turno = JSON.stringify([respuestas[0], vista_turno.shots_fired, vista_turno.sunk_enemy]);
    for (const c of cells_of(flota_rival).filter((x) => x !== acierto)) expect(lo_que_ve_turno).not.toContain(`"${c}"`);
    // Eventos Realtime: solo datos públicos, ninguna casilla sana del rival.
    for (const { evento } of e.eventos) {
      expect(evento).not.toHaveProperty('ships');
      expect(evento).not.toHaveProperty('boards');
    }
    const eventos = JSON.stringify(e.eventos);
    for (const c of cells_of(flota_rival).filter((x) => x !== acierto)) expect(eventos).not.toContain(`"${c}"`);
    await e.db.close();
  });

  test('state: ajeno recibe error; la vista de cada jugador solo trae su flota', async () => {
    const e = await montar_salas();
    const code = await sala_en_juego(e);
    expect((await e.llamar('state', caro, undefined, { code })).cuerpo.error.code).toBe('not_in_room');
    expect((await e.llamar('state', null, undefined, { code })).estado).toBe(401);
    const a = (await e.llamar('state', ana, undefined, { code })).cuerpo;
    const b = (await e.llamar('state', beto, undefined, { code })).cuerpo;
    expect(a.own_fleet).toEqual(fleet_a());
    expect(b.own_fleet).toEqual(fleet_b());
    await e.db.close();
  });

  test('abandono voluntario en batalla: gana el rival y se guarda el resultado; repetirlo es wrong_phase', async () => {
    const e = await montar_salas();
    const code = await sala_en_juego(e);
    expect((await e.llamar('abandon', ana, { code })).cuerpo).toMatchObject({ status: 'abandoned' });
    expect((await e.db.query<any>(`select winner_id, end_reason from public.rooms`)).rows[0]).toEqual({ winner_id: beto, end_reason: 'abandon' });
    expect(await cuenta(e, 'public.match_results')).toBe(1);
    expect((await e.llamar('abandon', ana, { code })).cuerpo.error.code).toBe('wrong_phase');
    expect(await cuenta(e, 'public.match_results')).toBe(1);
    expect(e.eventos.filter((x) => (x.evento as any).type === 'game_over')).toHaveLength(1);
    await e.db.close();
  });

  test('revancha: con uno solo no hay sala; con ambos se crea una sala nueva en placing', async () => {
    const e = await montar_salas();
    const code = await sala_en_juego(e);
    await jugar_hasta_el_final(e, code);
    const uno = await e.llamar('rematch', ana, { code });
    expect(uno.cuerpo).toMatchObject({ you_requested: true, opponent_requested: false, rematch_code: null });
    expect(await cuenta(e, 'public.rooms')).toBe(1);
    expect((await e.llamar('rematch', ana, { code })).cuerpo.rematch_code).toBeNull();
    const dos = await e.llamar('rematch', beto, { code });
    expect(dos.cuerpo.rematch_code).toMatch(/^[A-Z0-9]{6}$/);
    expect(await cuenta(e, 'public.rooms')).toBe(2);
    const nueva = (await e.db.query<any>(`select host_id, guest_id, status from public.rooms where code = '${dos.cuerpo.rematch_code}'`)).rows[0];
    expect(nueva).toEqual({ host_id: ana, guest_id: beto, status: 'placing' });
    expect((await e.llamar('rematch', ana, { code })).cuerpo.rematch_code).toBe(dos.cuerpo.rematch_code);
    expect(await cuenta(e, 'public.rooms')).toBe(2);
    await e.db.close();
  });

  test('challenge: amigo aceptado crea sala invitada y notifica; no amigo, pendiente o bloqueado se rechaza igual', async () => {
    const e = await montar_salas();
    e.amistades.set([ana, beto].sort().join('|'), 'accepted');
    e.amistades.set([ana, caro].sort().join('|'), 'blocked');
    const ok = await e.llamar('challenge', ana, { friend_id: beto });
    expect(ok.estado).toBe(201);
    const code = ok.cuerpo.code as string;
    expect(e.eventos.find((x) => x.canal === `user:${beto}`)?.evento).toEqual({ type: 'challenge_received', code, from_id: ana });
    expect((await e.db.query<any>(`select invited_id from public.rooms`)).rows[0].invited_id).toBe(beto);
    // solo el invitado puede unirse
    expect((await e.llamar('join', caro, { code })).cuerpo.error.code).toBe('not_invited');
    expect((await e.llamar('join', beto, { code })).estado).toBe(200);
    for (const amigo of [caro, '44444444-4444-4444-8444-444444444444']) {
      const r = await e.llamar('challenge', ana, { friend_id: amigo });
      expect([r.estado, r.cuerpo.error.code]).toEqual([403, 'not_friends']);
    }
    expect((await e.llamar('challenge', ana, { friend_id: 'no-uuid' })).estado).toBe(400);
    expect(await cuenta(e, 'public.rooms')).toBe(1);
    await e.db.close();
  });
});

test.describe('salas: concurrencia, tiempos e idempotencia', () => {
  test('dos disparos simultáneos del mismo jugador: solo se registra uno', async () => {
    const e = await montar_salas();
    const code = await sala_en_juego(e);
    const turno = await turno_de(e, code);
    const [a, b] = await Promise.all([e.llamar('shoot', turno, { code, cell: 'F1' }), e.llamar('shoot', turno, { code, cell: 'F2' })]);
    expect([a.estado, b.estado].sort()).toEqual([200, 409]);
    const perdedor = a.estado === 409 ? a : b;
    expect(perdedor.cuerpo.error.code).toBe('not_your_turn');
    expect(await cuenta(e, 'public.room_shots')).toBe(1);
    expect((await e.db.query<any>(`select shot_count from public.rooms`)).rows[0].shot_count).toBe(1);
    expect(e.eventos.filter((x) => (x.evento as any).type === 'turn_changed')).toHaveLength(1);
    await e.db.close();
  });

  test('tick: turno vencido pasa al rival una sola vez y repetirlo no hace nada; el disparo vencido pierde el turno', async () => {
    const e = await montar_salas();
    const code = await sala_en_juego(e);
    const turno = await turno_de(e, code);
    const otro = turno === ana ? beto : ana;
    e.reloj.ahora = t0 + 10_000 + 46_000;
    const a = await e.llamar('tick', ana, { code });
    expect(a.cuerpo.turn_player_id).toBe(otro);
    const rev1 = (await e.db.query<any>(`select rev from public.rooms`)).rows[0].rev;
    const b = await e.llamar('tick', beto, { code });
    expect(b.cuerpo.turn_player_id).toBe(otro);
    expect((await e.db.query<any>(`select rev from public.rooms`)).rows[0].rev).toBe(rev1);
    expect(e.eventos.filter((x) => (x.evento as any).reason === 'timeout')).toHaveLength(1);
    const tarde = await e.llamar('shoot', turno, { code, cell: 'F1' });
    expect(tarde.cuerpo.error.code).toBe('not_your_turn');
    expect((await e.llamar('tick', caro, { code })).cuerpo.error.code).toBe('not_in_room');
    await e.db.close();
  });

  test('heartbeat mantiene vivo al jugador; sin latido 2 min la petición siguiente aplica el abandono', async () => {
    const e = await montar_salas();
    const code = await sala_en_juego(e);
    e.reloj.ahora = t0 + 10_000 + 100_000;
    expect((await e.llamar('heartbeat', ana, { code })).estado).toBe(200);
    e.reloj.ahora = t0 + 10_000 + 130_000; // Beto lleva 130 s sin latido
    const r = await e.llamar('heartbeat', ana, { code });
    expect(r.cuerpo.status).toBe('abandoned');
    expect((await e.db.query<any>(`select winner_id, end_reason from public.rooms`)).rows[0]).toEqual({ winner_id: ana, end_reason: 'timeout_abandon' });
    expect(await cuenta(e, 'public.match_results')).toBe(1);
    await e.db.close();
  });

  test('expire_rooms(): turno vencido, 2 min sin latido y 30 min inactiva; idempotente y coherente con el módulo puro', async () => {
    const e = await montar_salas();
    const en_turno = await sala_en_juego(e);
    const desconectada = await sala_en_juego(e);
    const inactiva = await sala_en_colocacion(e);
    const reciente = await sala_en_colocacion(e);
    const base = t0 + 10_000;
    // Los latidos mantienen vivas las salas en batalla salvo la «desconectada».
    await e.db.exec(`update public.rooms set last_activity_at = public.rooms_ts(${t0 - 31 * 60_000}) where code = '${inactiva}'`);
    await e.db.exec(`update public.rooms set host_seen_at = public.rooms_ts(${base + 100_000}), guest_seen_at = public.rooms_ts(${base + 100_000}) where code = '${en_turno}'`);
    await e.db.exec(`update public.rooms set host_seen_at = public.rooms_ts(${base + 100_000}), guest_seen_at = public.rooms_ts(${base - 60_000}) where code = '${desconectada}'`);

    const ahora = base + 125_000;
    const cargada = await almacen_por_rpc(async (f, a) => (f === 'rooms_load' ? (await e.db.query<any>('select public.rooms_load($1) as r', [a.p_code])).rows[0].r : null)).cargar(en_turno);
    const esperado = expire_match(cargada!.state, ahora).state.room;

    expect(await barrer(e.db, ahora)).toBe(3);
    expect(await barrer(e.db, ahora)).toBe(0); // idempotente
    const filas = Object.fromEntries((await e.db.query<any>(`select code, status, end_reason, winner_id from public.rooms`)).rows.map((r: any) => [r.code, r]));
    expect(filas[inactiva]).toMatchObject({ status: 'abandoned', end_reason: 'inactive', winner_id: null });
    expect(filas[reciente].status).toBe('placing');
    expect(filas[desconectada]).toMatchObject({ status: 'abandoned', end_reason: 'timeout_abandon', winner_id: ana });
    expect(filas[en_turno].status).toBe('battle');
    expect(filas[en_turno].status).toBe(esperado.status);
    const turno_sql = (await e.db.query<any>(`select turn_player_id, public.rooms_ms(turn_deadline) as d from public.rooms where code = '${en_turno}'`)).rows[0];
    expect(turno_sql.turn_player_id).toBe(esperado.turn_player_id);
    expect(Number(turno_sql.d)).toBe(esperado.turn_deadline);
    expect(await cuenta(e, 'public.match_results')).toBe(1);
    // el endpoint ve el estado barrido y no lo duplica
    e.reloj.ahora = ahora;
    expect((await e.llamar('state', ana, undefined, { code: desconectada })).cuerpo.status).toBe('abandoned');
    expect(await cuenta(e, 'public.match_results')).toBe(1);
    await e.db.close();
  });
});

test.describe('salas: RLS con la sesión de cada rol', () => {
  async function con_partida() {
    const e = await montar_salas();
    const code = await sala_en_juego(e);
    await e.llamar('shoot', await turno_de(e, code), { code, cell: 'F1' });
    const id = (await e.db.query<{ id: string }>(`select id from public.rooms where code = '${code}'`)).rows[0].id;
    await e.db.query(`insert into public.match_results (room_id, winner_id, loser_id, winner_shots, loser_shots) values ($1, $2, $3, 1, 1)`, [id, ana, beto]);
    return { e, code, id };
  }

  test('cada jugador lee solo su propio tablero; el del rival no devuelve filas', async () => {
    const { e, id } = await con_partida();
    const propio = await como<any>(e.db, { rol: 'authenticated', user_id: ana }, 'select player_id, ships from public.room_boards');
    expect(propio).toHaveLength(1);
    expect(propio[0].player_id).toBe(ana);
    expect(propio[0].ships).toEqual(fleet_a());
    expect(await como(e.db, { rol: 'authenticated', user_id: ana }, 'select * from public.room_boards where player_id = $1', [beto])).toHaveLength(0);
    expect(await como(e.db, { rol: 'authenticated', user_id: beto }, 'select * from public.room_boards where room_id = $1 and player_id = $2', [id, ana])).toHaveLength(0);
    await e.db.close();
  });

  test('ajeno y anónimo no obtienen filas de rooms, room_boards ni room_shots; match_results solo lo lee su participante', async () => {
    const { e } = await con_partida();
    for (const tabla of ['rooms', 'room_boards', 'room_shots']) {
      expect(await como(e.db, { rol: 'authenticated', user_id: caro }, `select * from public.${tabla}`), tabla).toHaveLength(0);
      const anon = await error_de(async () => {
        const f = await como(e.db, { rol: 'anon' }, `select * from public.${tabla}`);
        if (f.length) throw new Error('fuga');
      });
      expect(anon, tabla).not.toBe('fuga');
    }
    // Desde 0007 (online-ranking-simple) un participante lee SOLO sus resultados; ajenos y anónimos, nada.
    expect(await error_de(() => como(e.db, { rol: 'anon' }, 'select * from public.match_results'))).toMatch(/permission denied/);
    expect(await como(e.db, { rol: 'authenticated', user_id: caro }, 'select * from public.match_results')).toHaveLength(0);
    await e.db.close();
  });

  test('los participantes leen su sala y los disparos de la sala (solo resultados)', async () => {
    const { e } = await con_partida();
    for (const u of [ana, beto]) {
      expect(await como(e.db, { rol: 'authenticated', user_id: u }, 'select * from public.rooms')).toHaveLength(1);
      const tiros = await como<any>(e.db, { rol: 'authenticated', user_id: u }, 'select * from public.room_shots');
      expect(tiros).toHaveLength(1);
      expect(Object.keys(tiros[0]).sort()).toEqual(['cell', 'created_at', 'deflected', 'id', 'n', 'result', 'room_id', 'ship_id', 'shooter_id']); // `deflected` es público: ambos ven el desvío
    }
    await e.db.close();
  });

  test('un cliente no puede escribir rooms, room_boards, room_shots ni match_results; el servidor sí', async () => {
    const { e, id } = await con_partida();
    const yo = { rol: 'authenticated' as const, user_id: ana };
    const intentos = [
      `insert into public.room_shots (room_id, n, shooter_id, cell, result) values ('${id}', 99, '${ana}', 'J10', 'water')`,
      `update public.rooms set winner_id = '${ana}', turn_player_id = '${ana}'`,
      `update public.room_boards set ships = '[]'::jsonb`,
      `delete from public.room_boards`,
      `delete from public.room_shots`,
      `insert into public.rooms (code, host_id) values ('ABCDEF', '${ana}')`,
      `insert into public.match_results (room_id, winner_id, loser_id, winner_shots, loser_shots) values ('${id}', '${ana}', '${beto}', 1, 1)`,
    ];
    for (const sql of intentos) expect(await error_de(() => como(e.db, yo, sql)), sql).toMatch(/permission denied/);
    const antes = await e.db.query<any>(`select winner_id, turn_player_id from public.rooms`);
    expect(antes.rows[0].winner_id).toBeNull();
    expect(await cuenta(e, 'public.room_shots')).toBe(1);
    // las funciones del servidor no se pueden invocar con una sesión de cliente
    for (const rol of [{ rol: 'authenticated' as const, user_id: ana }, { rol: 'anon' as const }]) {
      expect(await error_de(() => como(e.db, rol, `select public.expire_rooms()`))).toMatch(/permission denied/);
      expect(await error_de(() => como(e.db, rol, `select public.rooms_load('AAAAAA')`))).toMatch(/permission denied/);
      expect(await error_de(() => como(e.db, rol, `select public.rooms_save('{}'::jsonb)`))).toMatch(/permission denied/);
    }
    // el servidor (service_role) sí
    expect(await como(e.db, { rol: 'service_role' }, 'select * from public.room_boards')).toHaveLength(2);
    await e.db.close();
  });
});
