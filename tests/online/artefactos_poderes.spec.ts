/** Fase 2 · poderes elementales y Escudo en el servidor: PGlite con las migraciones reales y el motor REAL (reejecución). */
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { catalogo_fase2 } from '../../src/engine/artefactos/catalogo';
import { paises_desbloqueados } from '../../src/engine/historia/campana';
import { country_catalog } from '../../src/data/country_catalog';
import { Simulacion, simular_ruta, type equipo_ruta } from '../../src/engine/historia';
import { bot_apuntar, bot_jugar, bot_usar_equipo } from '../../src/engine/historia/bot';
import { aplicar_migraciones, como, error_de } from './harness';
import { dar_anclas, montar_artefactos, type entorno_artefactos } from './artefactos_dobles';

test.describe.configure({ mode: 'serial' });

const SEMILLA = 4242;
let e: entorno_artefactos;
test.beforeAll(async () => {
  e = await montar_artefactos({ simular: simular_ruta as never });
});
test.afterAll(async () => {
  await e.db.close();
});

const [pais] = paises_desbloqueados([]);
const nivel = country_catalog.find((c) => c.name_en === pais)?.level as 1 | 2 | 3;
const comprar = (u: string, item_id: string, qty = 1) => e.http(e.h.comprar, 'POST', u, { item_id, qty, idem_key: randomUUID() });
const inicio = (u: string, equipo?: unknown) => e.http(e.historia.inicio, 'POST', u, { country: pais, ...(equipo === undefined ? {} : { equipo }) });
const fin = (u: string, run_id: string, cuerpo: Record<string, unknown> = {}) => e.http(e.historia.fin, 'POST', u, { run_id, eventos: [], ...cuerpo });
const existencias = async (u: string, id: string) => (await e.http(e.h.inventario, 'GET', u)).cuerpo.items.find((i: any) => i.item_id === id)?.qty ?? 0;
const saldo = async (u: string) => (await e.http(e.h.saldo, 'GET', u)).cuerpo.balance as number;
const motor = (id: string) => (id.startsWith('poder_') ? id.slice(6) : id);

/** Jugador con equipo comprado: juega con el bot y devuelve el cuerpo de `fin` tal como lo enviaría el cliente. */
async function preparar(u: string, lineas: { item_id: string; qty: number }[], forzar: string[] = []) {
  await dar_anclas(e, u, 5000);
  for (const l of lineas) expect((await comprar(u, l.item_id, l.qty)).estado).toBe(200);
  const ini = await inicio(u, lineas);
  expect(ini.estado).toBe(200);
  const equipo = Object.fromEntries(lineas.map((l) => [motor(l.item_id), l.qty])) as equipo_ruta;
  const sim = new Simulacion(SEMILLA, nivel, equipo);
  let n = 0;
  while (!sim.terminada && n++ < 12000) {
    bot_usar_equipo(sim);
    // Usos forzados (el bot a veces no los necesita en un país de nivel bajo): a partir de los 4 s, con cursor en el objetivo más urgente.
    for (const item of forzar) {
      if (sim.t_ms >= 4000 && sim.puede_usar(item as never)) {
        const p = bot_apuntar(sim) ?? { x: 0.5, y: 0.5 };
        sim.usar(item as never, p.x, p.y);
      }
    }
    bot_jugar(sim);
    sim.paso();
  }
  return { run_id: ini.cuerpo.run_id as string, sim, cuerpo: { eventos: sim.registro_disparos, carril: sim.registro_carriles, usos: sim.registro_usos } };
}

test.describe('Fase 2 · migración 0013', () => {
  test('añade los 5 artículos con los precios de la propuesta, sin tocar los existentes, y es idempotente', async () => {
    const filas = (await e.db.query<{ id: string; price: number; modes: string[]; kind: string }>(`select id, price, modes, kind from public.item_catalog where id = any($1) order by sort`, [catalogo_fase2.map((i) => i.id)])).rows;
    expect(filas.map((f) => [f.id, f.price])).toEqual(catalogo_fase2.map((i) => [i.id, i.price]));
    // Un precio cambiado a mano (o por otra migración) no se pisa al reaplicar: `on conflict do nothing`.
    await e.db.query(`update public.item_catalog set price = 777 where id = 'poder_hielo'`);
    const radio_antes = (await e.db.query<{ price: number }>(`select price from public.item_catalog where id = 'radio'`)).rows[0].price;
    expect(await error_de(() => aplicar_migraciones(e.db))).toBeNull();
    expect((await e.db.query<{ price: number }>(`select price from public.item_catalog where id = 'poder_hielo'`)).rows[0].price).toBe(777);
    expect((await e.db.query<{ price: number }>(`select price from public.item_catalog where id = 'radio'`)).rows[0].price).toBe(radio_antes);
    await e.db.query(`update public.item_catalog set price = 400 where id = 'poder_hielo'`);
  });

  test('RLS: ningún rol de cliente lee el catálogo ni ejecuta historia_iniciar; el endpoint del catálogo lo lista a quien tiene sesión', async () => {
    const u = await e.crear_usuario();
    for (const quien of [{ rol: 'anon' as const }, { rol: 'authenticated' as const, user_id: u }]) {
      expect(await error_de(() => como(e.db, quien, 'select * from public.item_catalog'))).toMatch(/permission denied/);
      expect(await error_de(() => como(e.db, quien, `select public.historia_iniciar(gen_random_uuid(), '${u}', 'x', 1, 1, now(), '[]'::jsonb, 'x')`))).toMatch(/permission denied/);
    }
    const r = await e.http(e.h.catalogo, 'GET', u, undefined, { kind: 'poder' });
    expect(r.estado).toBe(200);
    expect(r.cuerpo.items.map((i: any) => i.id).sort()).toEqual(['poder_corrosion', 'poder_fuego', 'poder_hielo', 'poder_rayo']);
    expect((await e.http(e.h.catalogo, 'GET', null)).estado).toBe(401);
  });

  test('la base rechaza equipos fuera de límites aunque se salte la validación del servicio (defensa en profundidad)', async () => {
    const u = await e.crear_usuario();
    const llamar = async (equipo: unknown) => (await e.db.query<{ r: any }>(`select public.historia_iniciar($1::uuid, $2::uuid, 'x', 1, 1, now(), $3::jsonb, $4) as r`, [randomUUID(), u, JSON.stringify(equipo), 'r'.repeat(40)])).rows[0].r;
    expect(await llamar([{ item_id: 'poder_fuego', qty: 2 }])).toEqual({ error: 'loadout_invalid' });
    expect(await llamar([{ item_id: 'escudo', qty: 2 }])).toEqual({ error: 'loadout_invalid' });
    expect(await llamar([{ item_id: 'escudo', qty: 1 }, { item_id: 'poder_fuego', qty: 1 }, { item_id: 'poder_hielo', qty: 1 }])).toEqual({ error: 'loadout_invalid' });
    expect(await llamar([{ item_id: 'radio', qty: 2 }, { item_id: 'reparacion', qty: 2 }, { item_id: 'escudo', qty: 1 }])).toEqual({ error: 'loadout_invalid' });
    expect((await e.db.query<{ n: number }>(`select count(*)::int as n from public.story_runs where user_id = $1`, [u])).rows[0].n).toBe(0);
  });
});

test.describe('Fase 2 · historia con poderes: inicio, reejecución, devolución', () => {
  test('compra, inicio con equipo, partida con el bot, fin: se acepta, se descuenta lo usado y se devuelve lo no usado', async () => {
    const u = await e.crear_usuario();
    const lineas = [{ item_id: 'escudo', qty: 1 }, { item_id: 'poder_hielo', qty: 1 }, { item_id: 'reparacion', qty: 2 }];
    const { run_id, sim, cuerpo } = await preparar(u, lineas, ['escudo', 'hielo']);
    for (const l of lineas) expect(await existencias(u, l.item_id)).toBe(0); // descontado al iniciar
    e.reloj.ahora += sim.duracion_ms + 200;
    const r = await fin(u, run_id, cuerpo);
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
    expect(r.cuerpo.status).toBe(sim.completada ? 'completada' : 'derrota');
    const usados: Record<string, number> = { escudo: sim.escudos_usados, poder_hielo: sim.poderes_usados.hielo, reparacion: sim.reparaciones_usadas };
    const reg = (await e.db.query<{ item_id: string; qty_declared: number; qty_used: number; devuelto: boolean }>(`select item_id, qty_declared, qty_used, devuelto from public.story_run_items where run_id = $1`, [run_id])).rows;
    for (const f of reg) {
      expect(f.qty_used, f.item_id).toBe(usados[f.item_id]);
      expect(f.devuelto).toBe(true);
      expect(await existencias(u, f.item_id), f.item_id).toBe(f.qty_declared - f.qty_used);
    }
    expect(sim.escudos_usados + sim.poderes_usados.hielo).toBeGreaterThan(0);
    // Cierre repetido: ni se devuelve ni se paga dos veces.
    expect((await fin(u, run_id, cuerpo)).estado).toBe(409);
    for (const f of reg) expect(await existencias(u, f.item_id)).toBe(f.qty_declared - f.qty_used);
  });

  test('los cuatro poderes: cada uno se reejecuta en el servidor y coincide con la partida en vivo', async () => {
    for (const id of ['poder_fuego', 'poder_hielo', 'poder_rayo', 'poder_corrosion']) {
      const u = await e.crear_usuario();
      const { run_id, sim, cuerpo } = await preparar(u, [{ item_id: id, qty: 1 }], [motor(id)]);
      e.reloj.ahora += sim.duracion_ms + 200;
      const r = await fin(u, run_id, cuerpo);
      expect(r.estado, id).toBe(200);
      const usado = sim.poderes_usados[motor(id) as 'fuego'];
      expect(usado, id).toBe(1);
      expect(await existencias(u, id), id).toBe(1 - usado);
      expect(r.cuerpo.anclas.devueltos, id).toEqual(usado === 1 ? {} : { [id]: 1 });
    }
  });

  test('uso imposible: poder no declarado, repetido, sin enfriamiento o sin cursor → 422 invalid_run y NO se devuelve nada', async () => {
    const casos: [string, unknown[]][] = [
      ['no declarado', [{ t: 1000, item: 'rayo', x: 0, y: 0 }, { t: 5000, item: 'corrosion', x: 0, y: 0 }]],
      ['repetido', [{ t: 5000, item: 'hielo' }, { t: 20000, item: 'hielo' }]],
      ['sin enfriamiento', [{ t: 5000, item: 'hielo' }, { t: 6000, item: 'fuego' }]],
      ['sin cursor', [{ t: 5000, item: 'rayo' }]],
      ['más escudos que unidades', [{ t: 4000, item: 'escudo' }, { t: 5000, item: 'escudo' }]],
    ];
    for (const [nombre, usos] of casos) {
      const u = await e.crear_usuario();
      await dar_anclas(e, u, 2000);
      await comprar(u, 'poder_hielo');
      await comprar(u, 'poder_fuego');
      await comprar(u, 'escudo');
      const ini = await inicio(u, [{ item_id: 'poder_hielo', qty: 1 }, { item_id: 'escudo', qty: 1 }]);
      e.reloj.ahora += 90_000;
      const r = await fin(u, ini.cuerpo.run_id, { usos });
      expect(r.estado, nombre).toBe(422);
      expect(r.cuerpo.error.code, nombre).toBe('invalid_run');
      expect(await existencias(u, 'poder_hielo'), nombre).toBe(0); // la trampa no devuelve el equipo
      expect(await existencias(u, 'escudo'), nombre).toBe(0);
      expect(await existencias(u, 'poder_fuego'), nombre).toBe(1); // lo no declarado nunca se tocó
    }
  });

  test('items inexistentes o cursores hostiles: 400 sin tocar la partida / 422 si el cursor sale de [-1, 1]', async () => {
    const u = await e.crear_usuario();
    await dar_anclas(e, u, 1000);
    await comprar(u, 'poder_rayo');
    const ini = await inicio(u, [{ item_id: 'poder_rayo', qty: 1 }]);
    expect((await fin(u, ini.cuerpo.run_id, { usos: [{ t: 10, item: 'banana' }] })).estado).toBe(400);
    expect((await fin(u, ini.cuerpo.run_id, { usos: [{ t: 10, item: 'rayo', x: 'a', y: 0 }] })).estado).toBe(400);
    e.reloj.ahora += 90_000;
    const rr = await fin(u, ini.cuerpo.run_id, { usos: [{ t: 10, item: 'rayo', x: 5, y: 0 }] });
    expect(rr.estado, JSON.stringify(rr.cuerpo)).toBe(422);
    expect(await existencias(u, 'poder_rayo')).toBe(0);
  });

  test('equipo fuera de límites o no poseído: 422 loadout_invalid / 403 not_owned y no queda partida abierta ni se descuenta nada', async () => {
    const u = await e.crear_usuario();
    await dar_anclas(e, u, 4000);
    for (const id of ['escudo', 'poder_fuego', 'poder_hielo', 'poder_rayo']) await comprar(u, id);
    const malos: unknown[] = [
      [{ item_id: 'poder_fuego', qty: 2 }],
      [{ item_id: 'escudo', qty: 1 }, { item_id: 'poder_fuego', qty: 1 }, { item_id: 'poder_hielo', qty: 1 }],
      [{ item_id: 'escudo', qty: 1 }, { item_id: 'poder_fuego', qty: 1 }, { item_id: 'poder_hielo', qty: 1 }, { item_id: 'poder_rayo', qty: 1 }],
      [{ item_id: 'poder_inventado', qty: 1 }],
      [{ item_id: 'poder_fuego', qty: 1 }, { item_id: 'poder_fuego', qty: 1 }],
    ];
    for (const m of malos) expect((await inicio(u, m)).cuerpo.error.code).toBe('loadout_invalid');
    expect((await inicio(u, [{ item_id: 'poder_corrosion', qty: 1 }])).cuerpo.error.code).toBe('not_owned'); // no lo posee
    for (const id of ['escudo', 'poder_fuego', 'poder_hielo', 'poder_rayo']) expect(await existencias(u, id)).toBe(1);
    expect((await e.db.query<{ n: number }>(`select count(*)::int as n from public.story_runs where user_id = $1 and status = 'en_curso'`, [u])).rows[0].n).toBe(0);
  });

  test('abandonar con poderes declarados devuelve todo, una sola vez', async () => {
    const u = await e.crear_usuario();
    await dar_anclas(e, u, 700);
    await comprar(u, 'poder_fuego');
    await comprar(u, 'escudo');
    await inicio(u, [{ item_id: 'poder_fuego', qty: 1 }, { item_id: 'escudo', qty: 1 }]);
    expect(await existencias(u, 'poder_fuego')).toBe(0);
    await inicio(u);
    await inicio(u);
    expect(await existencias(u, 'poder_fuego')).toBe(1);
    expect(await existencias(u, 'escudo')).toBe(1);
  });

  test('derrota: lo declarado y no usado se devuelve', async () => {
    const u = await e.crear_usuario();
    await dar_anclas(e, u, 700);
    await comprar(u, 'poder_hielo');
    const ini = await inicio(u, [{ item_id: 'poder_hielo', qty: 1 }]);
    // Ruta sin disparos ni carriles: el barco acaba hundido o agotando la prórroga (derrota); sin usos → se devuelve.
    e.reloj.ahora += 115_000;
    const r = await fin(u, ini.cuerpo.run_id, {});
    expect(r.estado).toBe(200);
    expect(r.cuerpo.status).toBe('derrota');
    expect(await existencias(u, 'poder_hielo')).toBe(1);
  });

  test('doble gasto: una sola unidad y 8 inicios simultáneos → nunca más de una partida con ella; inventario + declarado = 1', async () => {
    const u = await e.crear_usuario();
    await dar_anclas(e, u, 300);
    await comprar(u, 'escudo');
    const rs = await Promise.all(Array.from({ length: 8 }, () => inicio(u, [{ item_id: 'escudo', qty: 1 }])));
    expect(rs.some((r) => r.estado >= 500)).toBe(false);
    const declarado = (await e.db.query<{ n: number }>(`select coalesce(sum(qty_declared), 0)::int as n from public.story_run_items i join public.story_runs r on r.id = i.run_id where i.user_id = $1 and r.status = 'en_curso' and not i.devuelto`, [u])).rows[0].n;
    expect(declarado).toBeLessThanOrEqual(1);
    expect((await existencias(u, 'escudo')) + declarado).toBe(1);
    // Cierre por abandono: vuelve a 1 y no se duplica.
    await inicio(u);
    expect(await existencias(u, 'escudo')).toBe(1);
  });

  test('comprar: precios del servidor y tope de existencias (escudo 5, rayo 5)', async () => {
    const u = await e.crear_usuario();
    await dar_anclas(e, u, 9000);
    expect((await comprar(u, 'poder_rayo')).cuerpo).toMatchObject({ total: 900 });
    expect((await comprar(u, 'escudo', 5)).cuerpo).toMatchObject({ total: 1250, owned: 5 });
    expect((await comprar(u, 'escudo')).cuerpo.error.code).toBe('max_stock_reached');
    expect(await saldo(u)).toBe(9000 - 900 - 1250);
  });

  test('sin equipo nuevo: el cierre de siempre (sin `usos`, con el motor real) sigue funcionando y paga', async () => {
    const u = await e.crear_usuario();
    const ini = await inicio(u);
    const sim = new Simulacion(SEMILLA, nivel);
    let n = 0;
    while (!sim.terminada && n++ < 12000) {
      bot_jugar(sim);
      sim.paso();
    }
    e.reloj.ahora += sim.duracion_ms + 200;
    const r = await fin(u, ini.cuerpo.run_id, { eventos: sim.registro_disparos, carril: sim.registro_carriles, usos: sim.registro_usos });
    expect(r.estado).toBe(200);
    expect(r.cuerpo.status).toBe(sim.completada ? 'completada' : 'derrota');
  });
});
