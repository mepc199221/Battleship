/**
 * Fase 3: salas «artefactos», Desvío, atomicidad y seguridad (migración 0014 sobre PGlite + endpoints reales con dobles).
 * Los usuarios son los de `salas_dobles` (ids de prueba); el inventario se da por la función real `art_mover_inventario`.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { almacen_artefactos_por_rpc } from '../../api/_lib/artefactos/almacen_rpc';
import { crear_cripto } from '../../api/_lib/artefactos/cripto';
import { crear_handlers_artefactos } from '../../api/_lib/artefactos/servicio';
import { catalogo_fase3 } from '../../src/engine/artefactos/catalogo_fase3';
import { cells_of, fleet_a, fleet_b } from '../unit/online_helpers';
import { aplicar_migraciones, comprobar_rls_activo, como, error_de } from './harness';
import { ana, barrer, beto, caro, jwt, montar_salas, t0, type entorno_salas } from './salas_dobles';
import { rpc_sql } from './artefactos_dobles';

const dar = (e: entorno_salas, u: string, n: number) => e.db.query(`select public.art_mover_inventario($1::uuid, 'desvio', $2, 'compra', $3)`, [u, n, randomUUID()]);
const tengo = async (e: entorno_salas, u: string) => (await e.db.query<{ n: number }>(`select coalesce(sum(qty), 0)::int as n from public.inventory where user_id = $1 and item_id = 'desvio'`, [u])).rows[0].n;
const cuenta = async (e: entorno_salas, sql: string) => (await e.db.query<{ n: number }>(`select count(*)::int as n from ${sql}`)).rows[0].n;
const quoted = (cells: string[]) => cells.map((c) => `"${c}"`);

async function sala(e: entorno_salas, rules: 'clasica' | 'artefactos', listos = false, item_ana?: string, item_beto?: string): Promise<string> {
  const { cuerpo } = await e.llamar('create', ana, { rules });
  const code = cuerpo.code as string;
  await e.llamar('join', beto, { code });
  if (listos) {
    await e.llamar('ready', ana, { code, ships: fleet_a(), ...(item_ana ? { item: item_ana } : {}) });
    await e.llamar('ready', beto, { code, ships: fleet_b(), ...(item_beto ? { item: item_beto } : {}) });
  }
  return code;
}
const turno = async (e: entorno_salas, code: string) => (await e.llamar('state', ana, undefined, { code })).cuerpo.turn_player_id as string;

/** Lleva el turno a `quien`: si le toca al otro, este falla en una casilla de agua que no sea de buque. */
async function turno_de(e: entorno_salas, code: string, quien: string, relleno: string[]) {
  const otro = quien === ana ? beto : ana;
  if ((await turno(e, code)) === otro) {
    const r = await e.llamar('shoot', otro, { code, cell: relleno.shift()! });
    expect(r.estado).toBe(200);
  }
}

test.describe('salas artefactos: migración 0014, RLS y regla', () => {
  test('aplica en limpio, es idempotente, RLS activo y la semilla coincide con el catálogo del cliente', async () => {
    const e = await montar_salas();
    expect(await error_de(() => aplicar_migraciones(e.db))).toBeNull();
    expect(await comprobar_rls_activo(e.db)).toBeNull();
    const f = (await e.db.query<any>(`select id, price, rarity, kind, permanent, max_stock, modes, slots from public.item_catalog where id = 'desvio'`)).rows;
    expect(f).toEqual(catalogo_fase3.map((i) => ({ id: i.id, price: i.price, rarity: i.rarity, kind: i.kind, permanent: i.permanent, max_stock: i.max_stock, modes: i.modes, slots: i.slots })));
    await e.db.close();
  });

  test('tablas nuevas: ningún cliente (anon ni authenticated, ni participante) lee ni escribe; tampoco ejecutan las funciones', async () => {
    const e = await montar_salas();
    await dar(e, ana, 1);
    const code = await sala(e, 'artefactos', true, 'desvio');
    expect(await cuenta(e, 'public.room_loadouts')).toBe(1);
    for (const quien of [{ rol: 'anon' as const }, { rol: 'authenticated' as const, user_id: ana }, { rol: 'authenticated' as const, user_id: beto }]) {
      for (const t of ['room_loadouts', 'room_shot_audit', 'artifact_match_results']) {
        expect(await error_de(() => como(e.db, quien, `select * from public.${t}`)), `${t} como ${quien.rol}`).toMatch(/permission denied/);
        expect(await error_de(() => como(e.db, quien, `delete from public.${t}`)), `delete ${t}`).toMatch(/permission denied/);
      }
      for (const f of ['rooms_guardar(\'{}\'::jsonb)', `rooms_load('${code}')`, 'art_devolver_sala(gen_random_uuid())', `rooms_info('${code}')`]) {
        expect(await error_de(() => como(e.db, quien, `select public.${f}`)), f).toMatch(/permission denied/);
      }
    }
    // El servicio sí: service_role ejecuta.
    expect(await como(e.db, { rol: 'service_role' }, `select public.rooms_info('${code}') as r`)).toHaveLength(1);
    await e.db.close();
  });

  test('regla: clásica por defecto, artefactos al crear o retar, valor inválido 400, info pública, join la devuelve', async () => {
    const e = await montar_salas();
    const a = await e.llamar('create', ana);
    expect(a.estado).toBe(201);
    expect((await e.llamar('state', ana, undefined, { code: a.cuerpo.code })).cuerpo.rules).toBe('clasica');
    const b = await e.llamar('create', ana, { rules: 'artefactos' });
    expect((await e.llamar('info', caro, undefined, { code: b.cuerpo.code })).cuerpo).toMatchObject({ rules: 'artefactos', status: 'waiting', joinable: true });
    const j = await e.llamar('join', beto, { code: b.cuerpo.code });
    expect(j.cuerpo).toMatchObject({ rules: 'artefactos', status: 'placing' });
    expect((await e.llamar('create', ana, { rules: 'otra' })).cuerpo.error.code).toBe('invalid_request');
    expect((await e.llamar('create', ana, { rules: 'artefactos', extra: 1 })).estado).toBe(201);
    e.amistades.set([ana, beto].sort().join('|'), 'accepted');
    const r = await e.llamar('challenge', ana, { friend_id: beto, rules: 'artefactos' });
    expect(r.estado).toBe(201);
    expect((await e.llamar('info', beto, undefined, { code: r.cuerpo.code })).cuerpo.rules).toBe('artefactos');
    // reto reservado: un tercero no la ve
    expect((await e.llamar('info', caro, undefined, { code: r.cuerpo.code })).cuerpo.error.code).toBe('room_not_found');
    expect(e.eventos.some((x) => (x.evento as any).type === 'challenge_received' && (x.evento as any).rules === 'artefactos')).toBe(true);
    await e.db.close();
  });
});

test.describe('salas artefactos: declaración del artículo', () => {
  test('sala clásica rechaza artículos (409) y no registra el ready ni toca el inventario', async () => {
    const e = await montar_salas();
    await dar(e, ana, 2);
    const code = await sala(e, 'clasica');
    const r = await e.llamar('ready', ana, { code, ships: fleet_a(), item: 'desvio' });
    expect(r.estado).toBe(409);
    expect(r.cuerpo.error.code).toBe('items_not_allowed');
    expect((await e.llamar('state', ana, undefined, { code })).cuerpo.you_ready).toBe(false);
    expect(await tengo(e, ana)).toBe(2);
    expect(await cuenta(e, 'public.room_loadouts')).toBe(0);
    await e.db.close();
  });

  test('sin existencias: 403 not_owned y el ready NO se registra (se revierte entero); id desconocido 400', async () => {
    const e = await montar_salas();
    const code = await sala(e, 'artefactos');
    const r = await e.llamar('ready', ana, { code, ships: fleet_a(), item: 'desvio' });
    expect(r.estado).toBe(403);
    expect(r.cuerpo.error.code).toBe('not_owned');
    expect(await cuenta(e, 'public.room_boards')).toBe(0);
    expect((await e.llamar('state', ana, undefined, { code })).cuerpo.you_ready).toBe(false);
    for (const item of ['radio', 'poder_fuego', 7, { a: 1 }]) expect((await e.llamar('ready', ana, { code, ships: fleet_a(), item })).cuerpo.error.code).toBe('invalid_request');
    // ahora sin artículo sí puede
    expect((await e.llamar('ready', ana, { code, ships: fleet_a() })).estado).toBe(200);
    await e.db.close();
  });

  test('artículo ajeno: solo quien lo posee puede declararlo; descuento 1, evento a ambos, estado visible para los dos, sin doble descuento', async () => {
    const e = await montar_salas();
    await dar(e, beto, 3);
    const code = await sala(e, 'artefactos');
    expect((await e.llamar('ready', ana, { code, ships: fleet_a(), item: 'desvio' })).cuerpo.error.code).toBe('not_owned');
    expect((await e.llamar('ready', beto, { code, ships: fleet_b(), item: 'desvio' })).estado).toBe(200);
    expect(await tengo(e, beto)).toBe(2);
    expect(e.eventos.filter((x) => (x.evento as any).type === 'loadout_declared')).toEqual([{ canal: `room:${code}`, evento: { type: 'loadout_declared', player_id: beto, item_id: 'desvio', charges_left: 2 } }]);
    // reintento del mismo ready: rechazado, sin segundo descuento
    expect((await e.llamar('ready', beto, { code, ships: fleet_b(), item: 'desvio' })).cuerpo.error.code).toBe('already_ready');
    expect(await tengo(e, beto)).toBe(2);
    for (const q of [ana, beto]) {
      const s = (await e.llamar('state', q, undefined, { code })).cuerpo;
      expect(s.rules).toBe('artefactos');
      expect(s.loadouts[q === ana ? 'opponent' : 'you']).toEqual({ item_id: 'desvio', charges_left: 2 });
      expect(s.loadouts[q === ana ? 'you' : 'opponent']).toBeNull();
    }
    await e.db.close();
  });

  test('un solo artículo por jugador y partida (la restricción es de base: clave primaria)', async () => {
    const e = await montar_salas();
    await dar(e, ana, 2);
    const code = await sala(e, 'artefactos', true, 'desvio');
    const id = (await e.db.query<{ id: string }>(`select id from public.rooms where code = '${code}'`)).rows[0].id;
    expect(await error_de(() => e.db.exec(`insert into public.room_loadouts (room_id, player_id, item_id, charges_left, ref_idx) values ('${id}', '${ana}', 'desvio', 2, '${'x'.repeat(20)}')`))).toMatch(/room_loadouts_pkey|duplicate/);
    await e.db.close();
  });

  test('concurrencia: 1 unidad y dos salas a la vez, solo una declara; inventario 0 (nunca negativo)', async () => {
    const e = await montar_salas();
    await dar(e, ana, 1);
    const c1 = await sala(e, 'artefactos');
    const c2 = await sala(e, 'artefactos');
    const rs = await Promise.all([e.llamar('ready', ana, { code: c1, ships: fleet_a(), item: 'desvio' }), e.llamar('ready', ana, { code: c2, ships: fleet_a(), item: 'desvio' })]);
    expect(rs.map((r) => r.estado).sort()).toEqual([200, 403]);
    expect(await tengo(e, ana)).toBe(0);
    expect(await cuenta(e, 'public.room_loadouts')).toBe(1);
    expect(await cuenta(e, 'public.room_boards')).toBe(1);
    await e.db.close();
  });

  test('atomicidad: si pierde la carrera por rev no queda descuento, carga ni tablero; el reintento decide de nuevo', async () => {
    const e = await montar_salas();
    await dar(e, ana, 1);
    const code = await sala(e, 'artefactos');
    const cargada = (await e.db.query<{ r: any }>('select public.rooms_load($1) as r', [code])).rows[0].r;
    await e.llamar('heartbeat', beto, { code }); // sube rev
    const payload = {
      expected_rev: cargada.rev, room: { ...cargada.room, status: 'placing' },
      new_boards: [{ player_id: ana, ships: fleet_a() }], new_shots: [],
      new_loadouts: [{ player_id: ana, item_id: 'desvio', charges: 2, ref_idx: 'r'.repeat(24) }],
    };
    const r = (await e.db.query<{ r: unknown }>('select public.rooms_guardar($1::jsonb) as r', [JSON.stringify(payload)])).rows[0].r;
    expect(r).toBe(false);
    expect(await tengo(e, ana)).toBe(1);
    expect(await cuenta(e, 'public.room_loadouts')).toBe(0);
    expect(await cuenta(e, 'public.room_boards')).toBe(0);
    expect(await cuenta(e, 'public.inventory_log where reason = \'sala_declaracion\'')).toBe(0);
    // y el reintento por API funciona
    expect((await e.llamar('ready', ana, { code, ships: fleet_a(), item: 'desvio' })).estado).toBe(200);
    expect(await tengo(e, ana)).toBe(0);
    await e.db.close();
  });

  test('sin clave de cifrado configurada, declarar falla cerrado (config_error) y no escribe nada', async () => {
    const e = await montar_salas({ sin_cripto: true });
    await dar(e, ana, 1);
    const code = await sala(e, 'artefactos');
    const r = await e.llamar('ready', ana, { code, ships: fleet_a(), item: 'desvio' });
    expect(r.estado).toBe(500);
    expect(await tengo(e, ana)).toBe(1);
    expect(await cuenta(e, 'public.room_boards')).toBe(0);
    await e.db.close();
  });
});

test.describe('salas artefactos: devolución, revancha y ranking', () => {
  test('sala abandonada antes de empezar: el artículo vuelve UNA sola vez (abandon y barrido)', async () => {
    const e = await montar_salas();
    await dar(e, ana, 1);
    const code = await sala(e, 'artefactos');
    await e.llamar('ready', ana, { code, ships: fleet_a(), item: 'desvio' });
    expect(await tengo(e, ana)).toBe(0);
    expect((await e.llamar('abandon', ana, { code })).estado).toBe(200);
    expect(await tengo(e, ana)).toBe(1);
    await barrer(e.db, t0 + 40 * 60_000);
    await e.llamar('tick', ana, { code });
    expect(await tengo(e, ana)).toBe(1);
    expect(await cuenta(e, `public.inventory_log where reason = 'sala_devolucion'`)).toBe(1);
    await e.db.close();
  });

  test('sala inactiva en placing que caduca (barrido): devuelve el artículo una vez', async () => {
    const e = await montar_salas();
    await dar(e, ana, 1);
    const code = await sala(e, 'artefactos');
    await e.llamar('ready', ana, { code, ships: fleet_a(), item: 'desvio' });
    expect(await barrer(e.db, t0 + 31 * 60_000)).toBe(1);
    expect(await tengo(e, ana)).toBe(1);
    await barrer(e.db, t0 + 90 * 60_000);
    expect(await tengo(e, ana)).toBe(1);
    await e.db.close();
  });

  test('una batalla que ya empezó NO devuelve el artículo al abandonar', async () => {
    const e = await montar_salas();
    await dar(e, ana, 1);
    const code = await sala(e, 'artefactos', true, 'desvio');
    await e.llamar('abandon', ana, { code });
    expect(await tengo(e, ana)).toBe(0);
    await e.db.close();
  });

  test('revancha: hereda la regla pero el artículo no se arrastra', async () => {
    const e = await montar_salas();
    await dar(e, ana, 2);
    const code = await sala(e, 'artefactos', true, 'desvio');
    await e.llamar('abandon', beto, { code }); // termina la partida (abandono en batalla); revancha exige `finished`
    const objetivos = cells_of(fleet_b());
    // Partida nueva y completa para poder pedir revancha
    const c2 = await sala(e, 'artefactos', true, 'desvio');
    let i = 0;
    let j = 0;
    for (let p = 0; p < 80; p++) {
      const q = await turno(e, c2);
      const r = await e.llamar('shoot', q, { code: c2, cell: q === ana ? objetivos[i++] : `${'FGHIJ'[Math.floor(j / 10)]}${(j++ % 10) + 1}` });
      if (r.cuerpo.game_over) break;
    }
    await e.llamar('rematch', ana, { code: c2 });
    const rr = await e.llamar('rematch', beto, { code: c2 });
    const nueva = rr.cuerpo.rematch_code as string;
    const s = (await e.llamar('state', ana, undefined, { code: nueva })).cuerpo;
    expect(s.rules).toBe('artefactos');
    expect(s.loadouts).toEqual({ you: null, opponent: null });
    expect(await cuenta(e, `public.room_loadouts rl join public.rooms r on r.id = rl.room_id where r.code = '${nueva}'`)).toBe(0);
    await e.db.close();
  });

  test('ranking intacto: una partida artefactos NO entra en match_results/ranking; una clásica sí; historial aparte', async () => {
    const e = await montar_salas();
    await dar(e, ana, 1);
    const objetivos = cells_of(fleet_b());
    async function jugar(code: string) {
      let i = 0;
      let j = 0;
      for (let p = 0; p < 80; p++) {
        const q = await turno(e, code);
        const r = await e.llamar('shoot', q, { code, cell: q === ana ? objetivos[i++] : `${'FGHIJ'[Math.floor(j / 10)]}${(j++ % 10) + 1}` });
        expect(r.estado).toBe(200);
        if (r.cuerpo.game_over) return;
      }
    }
    await jugar(await sala(e, 'artefactos', true, 'desvio'));
    expect(await cuenta(e, 'public.match_results')).toBe(0);
    expect(await cuenta(e, 'public.artifact_match_results')).toBe(1);
    await jugar(await sala(e, 'clasica', true));
    expect(await cuenta(e, 'public.match_results')).toBe(1);
    expect(await cuenta(e, 'public.artifact_match_results')).toBe(1);
    // el ranking de amigos y el historial clásico no ven la artefactos
    expect(await cuenta(e, 'public.match_results where winner_id is not null')).toBe(1);
    // historial aparte por la API de artefactos
    const h = crear_handlers_artefactos({ almacen: almacen_artefactos_por_rpc((f, a) => rpc_sql(e.db, f, a)), cripto: crear_cripto({ claves: { 1: randomBytes(32) } }), ahora: () => t0 });
    let estado = 0;
    let cuerpo: any;
    const res = { status(c: number) { estado = c; return res; }, json(c: unknown) { cuerpo = c; return res; }, setHeader() { return res; } };
    await h.partidas({ method: 'GET', headers: { authorization: `Bearer ${jwt(ana)}` }, query: {} }, res as never);
    expect(estado).toBe(200);
    expect(cuerpo.matches).toHaveLength(1);
    expect(cuerpo.matches[0]).toMatchObject({ won: true, opponent_nickname: 'beto_2' });
    await h.partidas({ method: 'GET', headers: { authorization: `Bearer ${jwt(caro)}` }, query: {} }, res as never);
    expect(cuerpo.matches).toEqual([]);
    await e.db.close();
  });

  test('abandono por desconexión en sala artefactos (barrido) va al historial aparte, no al ranking', async () => {
    const e = await montar_salas();
    await dar(e, ana, 1);
    const code = await sala(e, 'artefactos', true, 'desvio');
    expect(await barrer(e.db, t0 + 10 * 60_000)).toBeGreaterThan(0);
    expect(await cuenta(e, 'public.match_results')).toBe(0);
    expect(await cuenta(e, 'public.artifact_match_results')).toBe(1);
    expect(code).toBeTruthy();
    await e.db.close();
  });
});

test.describe('salas artefactos: Desvío en la partida', () => {
  test('desvía sobre buque: agua, deflected, una carga menos; la apuntada no se marca y se puede repetir; sin cargas impacta', async () => {
    const e = await montar_salas();
    await dar(e, ana, 1);
    const code = await sala(e, 'artefactos', true, 'desvio'); // Ana (flota A-E) lleva Desvío
    const ship = cells_of(fleet_a());
    const relleno = ['F1', 'F2', 'F3', 'F4', 'F5'];
    const vistos: string[] = [];
    for (let k = 0; k < 2; k++) {
      await turno_de(e, code, beto, relleno);
      const r = await e.llamar('shoot', beto, { code, cell: 'A1' });
      expect(r.estado).toBe(200);
      expect(r.cuerpo).toMatchObject({ result: 'water', deflected: true, deflect_charges_left: 1 - k, ship_id: null });
      expect(ship).not.toContain(r.cuerpo.cell);
      expect(r.cuerpo.cell).not.toBe('A1');
      vistos.push(r.cuerpo.cell);
      const ev = e.eventos.filter((x) => (x.evento as any).type === 'shot_resolved').pop()!.evento as any;
      expect(ev).toMatchObject({ cell: r.cuerpo.cell, result: 'water', deflected: true, deflect_charges_left: 1 - k });
    }
    expect(new Set(vistos).size).toBe(2);
    expect((await e.llamar('state', beto, undefined, { code })).cuerpo.shots_fired.some((s: any) => s.cell === 'A1')).toBe(false); // la apuntada sigue libre
    const aud = (await e.db.query<any>('select aimed_cell, landed_cell, charges_after from public.room_shot_audit order by n')).rows;
    expect(aud.map((a) => a.aimed_cell)).toEqual(['A1', 'A1']);
    expect(aud.map((a) => a.charges_after)).toEqual([1, 0]);
    expect(await cuenta(e, 'public.room_shots where deflected')).toBe(2);
    // sin cargas: impacta normal
    await turno_de(e, code, beto, relleno);
    const r3 = await e.llamar('shoot', beto, { code, cell: 'A1' });
    expect(r3.cuerpo).toMatchObject({ result: 'hit' });
    expect(r3.cuerpo.deflected).toBeUndefined();
    expect((await e.llamar('state', ana, undefined, { code })).cuerpo.loadouts.you.charges_left).toBe(0);
    await e.db.close();
  });

  test('disparo a agua no gasta carga; repetir una casilla disparada da cell_already_shot sin gastar carga', async () => {
    const e = await montar_salas();
    await dar(e, ana, 1);
    const code = await sala(e, 'artefactos', true, 'desvio');
    await turno_de(e, code, beto, ['F1', 'F2']);
    expect((await e.llamar('shoot', beto, { code, cell: 'J10' })).cuerpo.deflected).toBeUndefined();
    await turno_de(e, code, beto, ['F2', 'F3']);
    expect((await e.llamar('shoot', beto, { code, cell: 'J10' })).cuerpo.error.code).toBe('cell_already_shot');
    expect((await e.llamar('state', beto, undefined, { code })).cuerpo.loadouts.opponent.charges_left).toBe(2);
    await e.db.close();
  });

  test('fuera de turno no se gasta carga; el Desvío solo protege a quien lo lleva', async () => {
    const e = await montar_salas();
    await dar(e, ana, 1);
    const code = await sala(e, 'artefactos', true, 'desvio');
    const t = await turno(e, code);
    const otro = t === ana ? beto : ana;
    expect((await e.llamar('shoot', otro, { code, cell: 'A1' })).cuerpo.error.code).toBe('not_your_turn');
    expect((await e.llamar('state', ana, undefined, { code })).cuerpo.loadouts.you.charges_left).toBe(2);
    // Ana dispara a Beto (que no lleva artículo): impacto normal
    await turno_de(e, code, ana, ['F1', 'F2']);
    expect((await e.llamar('shoot', ana, { code, cell: cells_of(fleet_b())[0] })).cuerpo.result).toBe('hit');
    await e.db.close();
  });

  test('SIN FUGA: respuestas, eventos y estados que ve el tirador no contienen casillas de buque del defensor (muestreo)', async () => {
    const e = await montar_salas();
    await dar(e, ana, 1);
    const code = await sala(e, 'artefactos', true, 'desvio');
    const ship = cells_of(fleet_a());
    await turno_de(e, code, beto, ['F1', 'F2']);
    const salida: string[] = [];
    for (let k = 0; k < 2; k++) {
      await turno_de(e, code, beto, ['F3', 'F4', 'F5', 'F6']);
      const apuntada = ship[10 + k * 3]; // distinta de A1; el cliente conoce la que él mismo apunta
      const r = await e.llamar('shoot', beto, { code, cell: apuntada });
      salida.push(JSON.stringify(r.cuerpo));
      salida.push(JSON.stringify((await e.llamar('state', beto, undefined, { code })).cuerpo));
    }
    salida.push(JSON.stringify(e.eventos.map((x) => x.evento)));
    const todo = salida.join('\n');
    // ni la flota del defensor ni (siendo la apuntada) la casilla desviada hacia un buque
    for (const c of quoted(ship)) expect(todo, `fuga de ${c}`).not.toContain(c);
    // filas legibles por el tirador (RLS): ninguna columna con flota
    const filas = await como<any>(e.db, { rol: 'authenticated', user_id: beto }, 'select * from public.room_shots');
    expect(JSON.stringify(filas)).not.toMatch(/aimed|ships|charges/);
    expect(await error_de(() => como(e.db, { rol: 'authenticated', user_id: beto }, 'select * from public.room_boards where player_id <> auth.uid()'))).toBeNull();
    expect(await como(e.db, { rol: 'authenticated', user_id: beto }, 'select * from public.room_boards where player_id = $1', [ana])).toEqual([]);
    await e.db.close();
  });
});
