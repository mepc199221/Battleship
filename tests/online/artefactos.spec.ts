import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { crear_cripto } from '../../api/_lib/artefactos/cripto';
import { catalogo } from '../../src/engine/artefactos/catalogo';
import { paises_desbloqueados } from '../../src/engine/historia/campana';
import { country_catalog } from '../../src/data/country_catalog';
import { aplicar_migraciones, comprobar_rls_activo, como, error_de } from './harness';
import { dar_anclas, montar_artefactos, type entorno_artefactos } from './artefactos_dobles';

test.describe.configure({ mode: 'serial' });

let e: entorno_artefactos;
test.beforeAll(async () => {
  e = await montar_artefactos();
  process.env.ANCLAS_POR_JUGAR = 'on'; // la fórmula de premios sigue cubierta; por defecto (apagado) no se paga nada: ver el bloque «sin premios por jugar»
});
test.afterAll(async () => {
  delete process.env.ANCLAS_POR_JUGAR;
  await e.db.close();
});

const nueva_idem = () => randomUUID();
const comprar = (u: string, item_id: string, qty = 1, idem_key = nueva_idem(), extra: object = {}) => e.http(e.h.comprar, 'POST', u, { item_id, qty, idem_key, ...extra });
const saldo = async (u: string) => (await e.http(e.h.saldo, 'GET', u)).cuerpo.balance as number;
const tablas = ['item_catalog', 'wallets', 'wallet_ledger', 'inventory', 'inventory_log', 'equipment', 'purchases', 'daily_claims', 'story_run_items'];

test.describe('migración 0012: esquema, RLS y permisos', () => {
  test('es idempotente, deja RLS activo en todo y la semilla coincide con el catálogo del cliente', async () => {
    expect(await error_de(() => aplicar_migraciones(e.db))).toBeNull();
    expect(await comprobar_rls_activo(e.db)).toBeNull();
    const filas = (await e.db.query<{ id: string; price: number; rarity: string; kind: string; permanent: boolean; max_stock: number; modes: string[]; slots: string[] }>('select * from public.item_catalog order by sort')).rows;
    expect(filas.map((f) => ({ id: f.id, price: f.price, rarity: f.rarity, kind: f.kind, permanent: f.permanent, max_stock: f.max_stock, modes: f.modes, slots: f.slots }))).toEqual(
      catalogo.map((i) => ({ id: i.id, price: i.price, rarity: i.rarity, kind: i.kind, permanent: i.permanent, max_stock: i.max_stock, modes: i.modes, slots: i.slots })),
    );
  });

  test('ningún cliente (anon ni authenticated) lee ni escribe NINGUNA tabla, ni lo suyo; tampoco ejecuta las funciones', async () => {
    const a = await e.crear_usuario();
    await dar_anclas(e, a, 500);
    for (const quien of [{ rol: 'anon' as const }, { rol: 'authenticated' as const, user_id: a }]) {
      for (const t of tablas) {
        expect(await error_de(() => como(e.db, quien, `select * from public.${t}`)), `select ${t} como ${quien.rol}`).toMatch(/permission denied/);
        expect(await error_de(() => como(e.db, quien, `delete from public.${t}`)), `delete ${t}`).toMatch(/permission denied/);
      }
      expect(await error_de(() => como(e.db, quien, `insert into public.wallets (user_id, saldo_cifrado) values ('${a}', '${'x'.repeat(30)}')`))).toMatch(/permission denied/);
      expect(await error_de(() => como(e.db, quien, `update public.wallets set version = 99`))).toMatch(/permission denied/);
      for (const f of ['art_leer_monedero(gen_random_uuid())', 'art_leer_catalogo()', `art_acreditar(gen_random_uuid(), 0, 'x', '[]'::jsonb, null)`]) {
        expect(await error_de(() => como(e.db, quien, `select public.${f}`)), f).toMatch(/permission denied/);
      }
    }
    // service_role sí.
    expect((await como(e.db, { rol: 'service_role' }, 'select count(*)::int as n from public.wallets'))[0]).toBeTruthy();
  });

  test('el libro es inmutable (también para service_role) salvo la cascada por borrado de cuenta', async () => {
    const u = await e.crear_usuario();
    await dar_anclas(e, u, 300);
    expect(await error_de(() => como(e.db, { rol: 'service_role' }, `update public.wallet_ledger set origen = 'ajuste' where user_id = '${u}'`))).toMatch(/inmutable/);
    expect(await error_de(() => como(e.db, { rol: 'service_role' }, `delete from public.wallet_ledger where user_id = '${u}'`))).toMatch(/inmutable/);
    expect(await error_de(() => como(e.db, { rol: 'service_role' }, `truncate public.wallet_ledger`))).not.toBeNull();
    await comprar(u, 'pint_carbon'); // sin saldo suficiente: no cambia nada
    await dar_anclas(e, u, 0 + 1);
    await e.db.query(`delete from auth.users where id = $1`, [u]);
    for (const t of ['wallets', 'wallet_ledger', 'inventory', 'purchases']) {
      expect((await e.db.query<{ n: number }>(`select count(*)::int as n from public.${t} where user_id = $1`, [u])).rows[0].n, t).toBe(0);
    }
  });
});

test.describe('saldo cifrado y trazabilidad', () => {
  test('la base no contiene saldo, importes ni referencias en claro; solo paquetes cifrados e índices ciegos', async () => {
    const u = await e.crear_usuario();
    await dar_anclas(e, u, 777);
    const idem = nueva_idem();
    expect((await comprar(u, 'radio', 1, idem)).estado).toBe(200);
    const filas = [
      ...(await e.db.query('select * from public.wallets where user_id = $1', [u])).rows,
      ...(await e.db.query('select * from public.wallet_ledger where user_id = $1', [u])).rows,
      ...(await e.db.query('select * from public.purchases where user_id = $1', [u])).rows,
    ];
    const volcado = JSON.stringify(filas);
    expect(filas.length).toBeGreaterThanOrEqual(4);
    // Como número suelto (no como trozo de un texto cifrado base64, que es aleatorio y puede contener «777» por azar).
    const suelto = (n: number) => new RegExp(`(?<![A-Za-z0-9+/_=.:-])${n}(?![A-Za-z0-9+/_=.:-])`);
    expect(volcado).not.toMatch(suelto(777));
    expect(volcado).not.toMatch(suelto(577)); // saldo restante
    expect(volcado).not.toContain(idem); // la clave de idempotencia solo existe como índice ciego
    expect(volcado).not.toMatch(/"(saldo|balance|importe|delta)"\s*:\s*-?\d/);
    const w = (await e.db.query<{ saldo_cifrado: string; version: number }>('select saldo_cifrado, version from public.wallets where user_id = $1', [u])).rows[0];
    expect(w.saldo_cifrado.startsWith('bn1.')).toBe(true);
    expect(w.version).toBe(2);
    expect(e.cripto.abrir_estado(u, w.saldo_cifrado).s).toBe(577);
  });

  test('un paquete copiado a otro usuario no se descifra: el monedero ajeno no se puede leer ni suplantar', async () => {
    const a = await e.crear_usuario();
    const b = await e.crear_usuario();
    await dar_anclas(e, a, 900);
    await dar_anclas(e, b, 10);
    const paquete_a = (await e.db.query<{ saldo_cifrado: string }>('select saldo_cifrado from public.wallets where user_id = $1', [a])).rows[0].saldo_cifrado;
    expect(() => e.cripto.abrir_estado(b, paquete_a)).toThrow();
    // Ataque de base: pegar el monedero de A en la fila de B. La API no lo acepta ni filtra nada.
    await e.db.query('update public.wallets set saldo_cifrado = $1 where user_id = $2', [paquete_a, b]);
    const r = await e.http(e.h.saldo, 'GET', b);
    expect(r.estado).toBe(500);
    expect(JSON.stringify(r.cuerpo)).not.toMatch(/900|bn1\./);
    await e.db.query('update public.wallets set saldo_cifrado = (select saldo_cifrado from public.wallets where user_id = $1) where user_id = $1', [b]); // no-op
  });

  test('sin clave de cifrado: falla cerrada con error genérico y no escribe nada', async () => {
    const sin = await montar_artefactos({ cripto: crear_cripto({ claves: {} }) });
    const u = await sin.crear_usuario();
    const r = await sin.http(sin.h.comprar, 'POST', u, { item_id: 'radio', qty: 1, idem_key: nueva_idem() });
    expect(r.estado).toBe(500);
    expect(r.cuerpo.error.code).toBe('config_error');
    const b = await sin.http(sin.h.bonificacion, 'POST', u);
    expect(b.estado).toBe(500);
    for (const t of ['wallets', 'wallet_ledger', 'purchases', 'inventory']) {
      expect((await sin.db.query<{ n: number }>(`select count(*)::int as n from public.${t}`)).rows[0].n, t).toBe(0);
    }
    await sin.db.close();
  });
});

test.describe('API de artefactos', () => {
  test('exige sesión, método correcto y rechaza claves desconocidas', async () => {
    for (const [n, h] of Object.entries(e.h)) expect((await e.http(h, ['comprar', 'equipar', 'bonificacion'].includes(n) ? 'POST' : 'GET', null)).estado, n).toBe(401);
    const u = await e.crear_usuario();
    expect((await e.http(e.h.comprar, 'GET', u)).estado).toBe(405);
    expect((await comprar(u, 'radio', 1, nueva_idem(), { price: 1 })).cuerpo.error.code).toBe('invalid_request');
    expect((await comprar(u, 'radio', 1, nueva_idem(), { balance: 99999 })).cuerpo.error.code).toBe('invalid_request');
  });

  test('compra feliz, precio del servidor, inventario y libro; saldo insuficiente no cobra', async () => {
    const u = await e.crear_usuario();
    expect((await e.http(e.h.saldo, 'GET', u)).cuerpo).toMatchObject({ balance: 0, daily_cap: 400, can_claim: true });
    expect((await comprar(u, 'radio')).cuerpo.error.code).toBe('insufficient_funds');
    await dar_anclas(e, u, 1000);
    const r = await comprar(u, 'radio', 2);
    expect(r.estado).toBe(200);
    expect(r.cuerpo).toMatchObject({ ok: true, item_id: 'radio', qty: 2, total: 400, balance: 600, owned: 2, replay: false });
    expect((await e.http(e.h.inventario, 'GET', u)).cuerpo.items).toEqual([{ item_id: 'radio', qty: 2 }]);
    const hist = (await e.http(e.h.historial, 'GET', u)).cuerpo;
    expect(hist.movements.map((m: any) => [m.delta, m.origen, m.reason, m.balance_after])).toEqual([[-400, 'gasto', 'gasto_articulo', 600], [1000, 'regalo', 'ajuste_admin', 1000]]);
    expect(hist.next_cursor).toBeNull();
    const cat = (await e.http(e.h.catalogo, 'GET', u)).cuerpo.items;
    expect(cat).toHaveLength(17); // Fase 1 (11) + Fase 2 (5) + «desvio» (Fase 3)
    expect(cat.find((i: any) => i.id === 'radio')).toMatchObject({ owned: 2, available: true, price: 200 });
    expect(JSON.stringify(cat)).not.toMatch(/name|nombre|desc/i);
    const solo = (await e.http(e.h.catalogo, 'GET', u, undefined, { kind: 'consumible' })).cuerpo.items;
    expect(solo.map((i: any) => i.id).sort()).toEqual(['escudo', 'radio', 'reparacion']);
  });

  test('importes y cantidades hostiles: negativos, cero, decimales, enormes, ids inventados', async () => {
    const u = await e.crear_usuario();
    await dar_anclas(e, u, 1000);
    for (const qty of [-1, 0, 1.5, 100, 1e9, Number.NaN, '2', null]) {
      const r = await e.http(e.h.comprar, 'POST', u, { item_id: 'radio', qty, idem_key: nueva_idem() });
      expect(r.estado, String(qty)).toBe(400);
    }
    expect((await comprar(u, 'no_existe')).cuerpo.error.code).toBe('item_not_found');
    expect((await comprar(u, '../etc')).estado).toBe(400);
    expect((await e.http(e.h.comprar, 'POST', u, { item_id: 'radio', qty: 1, idem_key: 'no-uuid' })).estado).toBe(400);
    expect((await comprar(u, 'pint_carbon', 2)).estado).toBe(400); // permanente: una unidad
    expect(await saldo(u)).toBe(1000);
  });

  test('permanente ya poseído y max_stock', async () => {
    const u = await e.crear_usuario();
    await dar_anclas(e, u, 5000);
    expect((await comprar(u, 'pint_carbon')).estado).toBe(200);
    expect((await comprar(u, 'pint_carbon')).cuerpo.error.code).toBe('already_owned');
    expect((await comprar(u, 'reparacion', 10)).estado).toBe(200);
    expect((await comprar(u, 'reparacion', 1)).cuerpo.error.code).toBe('max_stock_reached');
    expect(await saldo(u)).toBe(5000 - 150 - 1200);
  });

  test('artículo retirado del catálogo: item_unavailable', async () => {
    const u = await e.crear_usuario();
    await dar_anclas(e, u, 500);
    await e.db.query(`update public.item_catalog set active = false where id = 'pint_coral'`);
    expect((await comprar(u, 'pint_coral')).cuerpo.error.code).toBe('item_unavailable');
    expect((await e.http(e.h.catalogo, 'GET', u)).cuerpo.items.some((i: any) => i.id === 'pint_coral')).toBe(false);
    await e.db.query(`update public.item_catalog set active = true where id = 'pint_coral'`);
  });

  test('replay: la misma idem_key no cobra dos veces, ni aunque el saldo ya no alcance', async () => {
    const u = await e.crear_usuario();
    await dar_anclas(e, u, 200);
    const k = nueva_idem();
    const a = await comprar(u, 'radio', 1, k);
    const b = await comprar(u, 'radio', 1, k);
    expect(a.cuerpo).toMatchObject({ replay: false, balance: 0 });
    expect(b.estado).toBe(200);
    expect(b.cuerpo).toMatchObject({ replay: true, total: 200, balance: 0, owned: 1 });
    expect(await saldo(u)).toBe(0);
    expect((await e.http(e.h.inventario, 'GET', u)).cuerpo.items).toEqual([{ item_id: 'radio', qty: 1 }]);
  });

  test('la clave de idempotencia de otro usuario no devuelve su compra', async () => {
    const a = await e.crear_usuario();
    const b = await e.crear_usuario();
    await dar_anclas(e, a, 200);
    await dar_anclas(e, b, 200);
    const k = nueva_idem();
    await comprar(a, 'radio', 1, k);
    const rb = await comprar(b, 'radio', 1, k);
    expect(rb.cuerpo).toMatchObject({ ok: true, replay: false });
    expect(await saldo(b)).toBe(0);
  });

  test('doble gasto concurrente: 20 compras a la vez con saldo para 3 cobran exactamente 3', async () => {
    const u = await e.crear_usuario();
    await dar_anclas(e, u, 600);
    const rs = await Promise.all(Array.from({ length: 20 }, () => comprar(u, 'radio')));
    const ok = rs.filter((r) => r.estado === 200);
    const caidas = rs.filter((r) => r.estado !== 200);
    expect(ok).toHaveLength(3);
    expect(caidas.every((r) => r.estado === 402 || r.estado === 409), JSON.stringify(caidas.map((r) => r.estado))).toBe(true);
    expect(rs.some((r) => r.estado >= 500)).toBe(false);
    expect(await saldo(u)).toBe(0);
    expect((await e.http(e.h.inventario, 'GET', u)).cuerpo.items).toEqual([{ item_id: 'radio', qty: 3 }]);
    const n = (await e.db.query<{ n: number }>(`select count(*)::int as n from public.wallet_ledger where user_id = $1 and reason = 'gasto_articulo'`, [u])).rows[0].n;
    expect(n).toBe(3);
  });

  test('misma idem_key en paralelo: se cobra una vez', async () => {
    const u = await e.crear_usuario();
    await dar_anclas(e, u, 1000);
    const k = nueva_idem();
    const rs = await Promise.all(Array.from({ length: 12 }, () => comprar(u, 'radio', 1, k)));
    expect(rs.every((r) => r.estado === 200)).toBe(true);
    expect(rs.filter((r) => !r.cuerpo.replay)).toHaveLength(1);
    expect(await saldo(u)).toBe(800);
  });

  test('permanente comprado en paralelo: una sola unidad y un solo cobro', async () => {
    const u = await e.crear_usuario();
    await dar_anclas(e, u, 1000);
    const rs = await Promise.all(Array.from({ length: 8 }, () => comprar(u, 'estela_dorada')));
    expect(rs.filter((r) => r.estado === 200)).toHaveLength(1);
    expect(await saldo(u)).toBe(500);
  });

  test('límite de compras por minuto: 429 con retry_after_s', async () => {
    const u = await e.crear_usuario();
    await dar_anclas(e, u, 100);
    for (let i = 0; i < 20; i++) {
      await e.db.query(`insert into public.purchases (user_id, item_id, qty, idem_idx, detalle_cifrado, created_at) values ($1, 'radio', 1, $2, $3, $4)`, [u, `idx_${randomUUID()}`, 'x'.repeat(30), new Date(e.reloj.ahora - 5000).toISOString()]);
    }
    const r = await comprar(u, 'radio');
    expect(r.estado).toBe(429);
    expect(r.cuerpo.error.retry_after_s).toBeGreaterThan(0);
  });

  test('equipar: solo lo propio, de la ranura correcta; el estilo multirranura ocupa las tres; desequipar', async () => {
    const a = await e.crear_usuario();
    const b = await e.crear_usuario();
    await dar_anclas(e, a, 5000);
    await comprar(a, 'camu_niebla');
    await comprar(a, 'estilo_fantasma');
    const eq = (u: string, slot: string, item_id: string | null) => e.http(e.h.equipar, 'POST', u, { slot, item_id });
    expect((await eq(b, 'casco', 'camu_niebla')).cuerpo.error.code).toBe('not_owned'); // artículo ajeno
    expect((await eq(a, 'estela', 'camu_niebla')).cuerpo.error.code).toBe('slot_mismatch');
    expect((await eq(a, 'casco', 'radio')).cuerpo.error.code).toBe('not_owned');
    expect((await eq(a, 'casco', 'inexistente')).cuerpo.error.code).toBe('item_not_found');
    expect((await eq(a, 'proa', 'camu_niebla')).estado).toBe(400);
    expect((await eq(a, 'casco', 'camu_niebla')).cuerpo.equipment).toEqual({ casco: 'camu_niebla', estela: null, hundimiento: null });
    expect((await eq(a, 'casco', 'estilo_fantasma')).cuerpo.equipment).toEqual({ casco: 'estilo_fantasma', estela: 'estilo_fantasma', hundimiento: 'estilo_fantasma' });
    expect((await eq(a, 'estela', null)).cuerpo.equipment).toEqual({ casco: 'estilo_fantasma', estela: null, hundimiento: 'estilo_fantasma' });
    expect((await e.http(e.h.inventario, 'GET', b)).cuerpo.equipment).toEqual({ casco: null, estela: null, hundimiento: null });
  });

  test('bonificación diaria: racha, ciclo de 7, reinicio al saltar un día y doble reclamo concurrente', async () => {
    const u = await e.crear_usuario();
    const reclamar = () => e.http(e.h.bonificacion, 'POST', u);
    const rs = await Promise.all(Array.from({ length: 6 }, reclamar));
    expect(rs.filter((r) => r.estado === 200)).toHaveLength(1);
    expect(rs.filter((r) => r.estado === 409).every((r) => r.cuerpo.error.code === 'already_claimed')).toBe(true);
    expect(rs.some((r) => r.estado >= 500)).toBe(false);
    expect(await saldo(u)).toBe(25);
    expect((await e.http(e.h.saldo, 'GET', u)).cuerpo).toMatchObject({ can_claim: false, streak: 1, earned_today: 0 }); // la bonificación no cuenta para el tope
    const esperadas = [25, 30, 30, 40, 40, 75, 25];
    for (let dia = 1; dia <= 6; dia++) {
      e.reloj.ahora += 24 * 3600 * 1000;
      expect((await reclamar()).cuerpo.amount, `día ${dia + 1}`).toBe(esperadas[dia - 1]);
    }
    e.reloj.ahora += 24 * 3600 * 1000;
    expect((await reclamar()).cuerpo).toMatchObject({ amount: 25, streak: 1 }); // ciclo
    e.reloj.ahora += 3 * 24 * 3600 * 1000; // salta días
    expect((await reclamar()).cuerpo).toMatchObject({ amount: 25, streak: 1 });
    e.reloj.ahora += 24 * 3600 * 1000 * 8; // deja el reloj en un día nuevo para el resto
  });

  test('historial paginado (20) y aislado por usuario', async () => {
    const u = await e.crear_usuario();
    const otro = await e.crear_usuario();
    await dar_anclas(e, otro, 50);
    for (let i = 0; i < 25; i++) await dar_anclas(e, u, 1);
    const p1 = (await e.http(e.h.historial, 'GET', u)).cuerpo;
    expect(p1.movements).toHaveLength(20);
    expect(p1.next_cursor).not.toBeNull();
    const p2 = (await e.http(e.h.historial, 'GET', u, undefined, { cursor: p1.next_cursor })).cuerpo;
    expect(p2.movements).toHaveLength(5);
    expect(p2.next_cursor).toBeNull();
    expect((await e.http(e.h.historial, 'GET', u, undefined, { cursor: 'abc' })).estado).toBe(400);
    expect((await e.http(e.h.historial, 'GET', otro)).cuerpo.movements).toHaveLength(1);
  });
});

test.describe('historia con equipo, premio y devolución', () => {
  const [pais] = paises_desbloqueados([]);
  const nivel = country_catalog.find((c) => c.name_en === pais)?.level as 1 | 2 | 3;
  const inicio = (u: string, equipo?: unknown) => e.http(e.historia.inicio, 'POST', u, { country: pais, ...(equipo === undefined ? {} : { equipo }) });
  const fin = (u: string, run_id: string, usos?: unknown) => e.http(e.historia.fin, 'POST', u, { run_id, eventos: [], ...(usos ? { usos } : {}) });
  const existencias = async (u: string, id: string) => (await e.http(e.h.inventario, 'GET', u)).cuerpo.items.find((i: any) => i.item_id === id)?.qty ?? 0;
  const sim = (r: Record<string, unknown>) => { e.simulado.resultado = () => r; };
  test.afterEach(() => { e.simulado.resultado = () => ({}); });

  test('sin equipo se comporta como antes y paga la conquista en Anclas (100 + 50 × nivel + 30 por estrella)', async () => {
    const u = await e.crear_usuario();
    const { cuerpo: ini } = await inicio(u);
    e.reloj.ahora += 1500;
    const r = await fin(u, ini.run_id);
    expect(r.estado).toBe(200);
    expect(r.cuerpo.status).toBe('completada');
    expect(r.cuerpo.anclas).toEqual({ ganados: 100 + 50 * nivel + 60, tope_diario: false, balance: 100 + 50 * nivel + 60, devueltos: {} });
    expect(await saldo(u)).toBe(100 + 50 * nivel + 60);
    // Segunda vez, mismas 2 estrellas: repetición 20 + 10 × nivel + 10 × estrellas.
    const { cuerpo: ini2 } = await inicio(u);
    e.reloj.ahora += 1500;
    const r2 = await fin(u, ini2.run_id);
    expect(r2.cuerpo.anclas.ganados).toBe(20 + 10 * nivel + 20);
    // Con 3 estrellas nuevas sobre la marca previa: solo 30 por la estrella nueva.
    const { cuerpo: ini3 } = await inicio(u);
    sim({ estrellas: 3 });
    e.reloj.ahora += 1500;
    expect((await fin(u, ini3.run_id)).cuerpo.anclas.ganados).toBe(30);
    const motivos = (await e.http(e.h.historial, 'GET', u)).cuerpo.movements.map((m: any) => m.reason).reverse();
    expect(motivos).toEqual(['historia_conquista', 'historia_estrella', 'historia_repeticion', 'historia_estrella']);
  });

  test('por defecto (sin ANCLAS_POR_JUGAR) la conquista, las estrellas y la repetición no pagan y el saldo no cambia', async () => {
    const antes = process.env.ANCLAS_POR_JUGAR;
    delete process.env.ANCLAS_POR_JUGAR; // decisión del dueño: las Anclas solo se obtienen recargando
    try {
      const u = await e.crear_usuario();
      const { cuerpo: ini } = await inicio(u);
      e.reloj.ahora += 1500;
      const r = await fin(u, ini.run_id);
      expect(r.estado).toBe(200);
      expect(r.cuerpo.status).toBe('completada');
      expect(r.cuerpo.anclas).toMatchObject({ ganados: 0, balance: 0 });
      expect(await saldo(u)).toBe(0);
    } finally {
      if (antes !== undefined) process.env.ANCLAS_POR_JUGAR = antes;
    }
  });

  test('derrota e inválida no pagan; el tope diario recorta el premio', async () => {
    const u = await e.crear_usuario();
    const { cuerpo: ini } = await inicio(u);
    sim({ completada: false, derrota: true, estrellas: 0 });
    e.reloj.ahora += 1500;
    const r = await fin(u, ini.run_id);
    expect(r.cuerpo.status).toBe('derrota');
    expect(r.cuerpo.anclas).toMatchObject({ ganados: 0 });
    expect(await saldo(u)).toBe(0);
    // Tope: el usuario ya ganó 395 hoy (estado cifrado manipulado por el servidor, no por el cliente).
    const { cargar_estado } = await import('../../api/_lib/artefactos/servicio');
    const { version, estado } = await cargar_estado(e.deps, u);
    await e.deps.almacen.acreditar({ user_id: u, version, dia: null, saldo_cifrado: e.cripto.sellar_estado(u, { ...estado, s: 395, g: 395 }), asientos: [{ origen: 'ganada', reason: 'historia_conquista', ref_idx: e.cripto.indice_ref(u, 'x'), importe_cifrado: e.cripto.sellar_importe(u, 395), saldo_cifrado: e.cripto.sellar_importe(u, 395) }] });
    sim({});
    const { cuerpo: ini2 } = await inicio(u);
    e.reloj.ahora += 1500;
    const r2 = await fin(u, ini2.run_id);
    expect(r2.cuerpo.anclas).toMatchObject({ ganados: 5, tope_diario: true, balance: 400 });
    expect((await e.http(e.h.saldo, 'GET', u)).cuerpo).toMatchObject({ balance: 400, earned_today: 400 });
  });

  test('inicio con equipo no poseído: 403 y no queda partida abierta; equipo inválido: 422', async () => {
    const u = await e.crear_usuario();
    expect((await inicio(u, [{ item_id: 'radio', qty: 1 }])).cuerpo.error.code).toBe('not_owned');
    expect((await e.db.query<{ n: number }>(`select count(*)::int as n from public.story_runs where user_id = $1`, [u])).rows[0].n).toBe(0);
    for (const malo of [[{ item_id: 'radio', qty: 3 }], [{ item_id: 'escudo', qty: 2 }], [{ item_id: 'radio', qty: 1 }, { item_id: 'radio', qty: 1 }], [{ item_id: 'radio', qty: 0 }], [{ item_id: 'radio', qty: 1, precio: 0 }], 'radio', [{ item_id: 'pint_carbon', qty: 1 }], [{ item_id: 'radio', qty: 2 }, { item_id: 'reparacion', qty: 2 }, { item_id: 'x', qty: 1 }]]) {
      expect((await inicio(u, malo)).cuerpo.error.code, JSON.stringify(malo)).toBe('loadout_invalid');
    }
  });

  test('equipo parcial: si falta una unidad no se descuenta nada (transacción única)', async () => {
    const u = await e.crear_usuario();
    await dar_anclas(e, u, 1000);
    await comprar(u, 'radio', 1);
    const r = await inicio(u, [{ item_id: 'radio', qty: 1 }, { item_id: 'reparacion', qty: 1 }]);
    expect(r.cuerpo.error.code).toBe('not_owned');
    expect(await existencias(u, 'radio')).toBe(1);
    expect((await e.db.query<{ n: number }>(`select count(*)::int as n from public.story_runs where user_id = $1`, [u])).rows[0].n).toBe(0);
  });

  test('equipo: se descuenta al iniciar, lo no usado se devuelve una vez y el premio es único (doble fin concurrente)', async () => {
    const u = await e.crear_usuario();
    await dar_anclas(e, u, 1000);
    await comprar(u, 'radio', 2);
    await comprar(u, 'reparacion', 2);
    const { cuerpo: ini } = await inicio(u, [{ item_id: 'radio', qty: 2 }, { item_id: 'reparacion', qty: 2 }]);
    expect(ini.run_id).toBeTruthy();
    expect(await existencias(u, 'radio')).toBe(0);
    expect(await existencias(u, 'reparacion')).toBe(0);
    sim({ radios_usados: 1, reparaciones_usadas: 1 });
    e.reloj.ahora += 1500;
    const antes = await saldo(u);
    const rs = await Promise.all([fin(u, ini.run_id, [{ t: 100 }, { t: 5000, item: 'reparacion' }]), fin(u, ini.run_id, [{ t: 100 }, { t: 5000, item: 'reparacion' }])]);
    expect(rs.map((r) => r.estado).sort()).toEqual([200, 409]);
    const ok = rs.find((r) => r.estado === 200)!;
    expect(ok.cuerpo.anclas.devueltos).toEqual({ radio: 1, reparacion: 1 });
    expect(await existencias(u, 'radio')).toBe(1);
    expect(await existencias(u, 'reparacion')).toBe(1);
    expect(await saldo(u)).toBe(antes + 100 + 50 * nivel + 60);
    expect((await fin(u, ini.run_id)).estado).toBe(409); // un tercer intento tampoco devuelve ni paga
    expect(await existencias(u, 'radio')).toBe(1);
    const reg = (await e.db.query<{ item_id: string; qty_declared: number; qty_used: number; devuelto: boolean }>(`select item_id, qty_declared, qty_used, devuelto from public.story_run_items where run_id = $1 order by item_id`, [ini.run_id])).rows;
    expect(reg).toEqual([{ item_id: 'radio', qty_declared: 2, qty_used: 1, devuelto: true }, { item_id: 'reparacion', qty_declared: 2, qty_used: 1, devuelto: true }]);
  });

  test('uso imposible (la reejecución acepta menos usos): 422 invalida y NO devuelve el equipo', async () => {
    const u = await e.crear_usuario();
    await dar_anclas(e, u, 400);
    await comprar(u, 'radio', 2);
    const { cuerpo: ini } = await inicio(u, [{ item_id: 'radio', qty: 2 }]);
    sim({ radios_usados: 0, reparaciones_usadas: 0 });
    e.reloj.ahora += 1500;
    const r = await fin(u, ini.run_id, [{ t: 100, item: 'reparacion' }]);
    expect(r.estado).toBe(422);
    expect(await existencias(u, 'radio')).toBe(0);
    expect(await saldo(u)).toBe(0);
    expect((await fin(u, ini.run_id)).estado).toBe(409);
  });

  test('abandonar (iniciar otra ruta con una abierta) devuelve todo lo declarado, una sola vez', async () => {
    const u = await e.crear_usuario();
    await dar_anclas(e, u, 700);
    await comprar(u, 'radio', 2);
    await comprar(u, 'reparacion', 2);
    await inicio(u, [{ item_id: 'radio', qty: 2 }, { item_id: 'reparacion', qty: 1 }]);
    expect(await existencias(u, 'radio')).toBe(0);
    const r2 = await inicio(u);
    expect(r2.estado).toBe(200);
    expect(await existencias(u, 'radio')).toBe(2);
    expect(await existencias(u, 'reparacion')).toBe(2);
    await inicio(u); // otra vez: no devuelve de nuevo
    expect(await existencias(u, 'radio')).toBe(2);
    const log = (await e.db.query<{ n: number }>(`select count(*)::int as n from public.inventory_log where user_id = $1 and reason = 'historia_devolucion'`, [u])).rows[0].n;
    expect(log).toBe(2);
  });

  test('el equipo ajeno no se puede usar: no se descuenta del inventario de otro', async () => {
    const a = await e.crear_usuario();
    const b = await e.crear_usuario();
    await dar_anclas(e, a, 200);
    await comprar(a, 'radio');
    expect((await inicio(b, [{ item_id: 'radio', qty: 1 }])).cuerpo.error.code).toBe('not_owned');
    expect(await existencias(a, 'radio')).toBe(1);
  });

  test('conflicto de versión al cerrar: la partida sigue abierta y nada se aplica', async () => {
    const u = await e.crear_usuario();
    await dar_anclas(e, u, 100);
    const { cuerpo: ini } = await inicio(u);
    const { cargar_estado } = await import('../../api/_lib/artefactos/servicio');
    const { version, estado } = await cargar_estado(e.deps, u);
    const rpc = (await import('./artefactos_dobles')).rpc_sql;
    const r = (await rpc(e.db, 'historia_registrar_fin_v2', {
      p_run: ini.run_id, p_user: u, p_status: 'completada', p_score: 1, p_hull: 1, p_shots: 1, p_hits: 1, p_duration_ms: 1, p_stars: 1, p_usados: {}, p_devolver: true,
      p_version: version - 1, p_saldo_cif: e.cripto.sellar_estado(u, { ...estado, s: 99999 }),
      p_asientos: [{ origen: 'ganada', reason: 'historia_conquista', ref_idx: e.cripto.indice_ref(u, 'z'), importe_cifrado: e.cripto.sellar_importe(u, 1), saldo_cifrado: e.cripto.sellar_importe(u, 1) }],
    })) as { conflicto?: boolean };
    expect(r.conflicto).toBe(true);
    expect((await e.db.query<{ status: string }>(`select status from public.story_runs where id = $1`, [ini.run_id])).rows[0].status).toBe('en_curso');
    expect(await saldo(u)).toBe(100);
  });
});
