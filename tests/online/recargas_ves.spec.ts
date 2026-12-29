import { randomBytes, randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { montar_recargas, type entorno_recargas } from './recargas_dobles';

test.describe.configure({ mode: 'serial' });

const hex = () => randomBytes(6).toString('hex');
const ves_env = () => ({
  RECARGAS_VES: 'on', TASA_VES_URL: 'https://proveedor-tasa.invalid/x', TASA_VES_CAMPO: 'promedio',
  VES_PAGO_MOVIL_BANCO: `banco-${hex()}`, VES_PAGO_MOVIL_TELEFONO: `tel-${hex()}`, VES_PAGO_MOVIL_DOCUMENTO: `doc-${hex()}`,
  VES_TRANSFERENCIA_BANCO: `banco-${hex()}`, VES_TRANSFERENCIA_CUENTA: `cta-${hex()}`, VES_TRANSFERENCIA_DOCUMENTO: `doc-${hex()}`, VES_TRANSFERENCIA_TITULAR: `tit-${hex()}`,
});

let e: entorno_recargas;
test.beforeAll(async () => {
  e = await montar_recargas({ env: ves_env() });
  e.tasa_fuente.valor = '40.5';
});
test.afterAll(async () => {
  await e.cerrar();
});

const admin = () => ({ authorization: `Bearer ${e.env.RECARGAS_ADMIN_SECRET}` });
const hoy = () => new Date(e.reloj.ahora).toISOString().slice(0, 10);
const nueva_ref = () => `R${randomBytes(5).toString('hex').toUpperCase()}`;

async function ves(u: string, metodo = 'pago_movil', paquete = 'marinero') {
  const r = await e.crear_pedido(u, metodo, paquete);
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  return r.cuerpo as { ref: string; ves: { ves_minor: number; tasa: string; vence_at: string; instrucciones: Record<string, string>; codigo: string }; estado: string; usd_minor: number };
}
const enviar = (u: string, ref: string, referencia: string, fecha = hoy()) => e.http(e.h.ves_referencia, 'POST', u, { ref, referencia, fecha });
const resolver = (cuerpo: object, cab: Record<string, string> = admin()) => e.http(e.h.ves_resolver, 'POST', null, cuerpo, {}, cab);
const por_verificar = async (u: string, metodo = 'pago_movil', paquete = 'marinero') => {
  const p = await ves(u, metodo, paquete);
  const ref_banco = nueva_ref();
  const r = await enviar(u, p.ref, ref_banco);
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  return { ...p, ref_banco };
};

test.describe('disponibilidad y cotización', () => {
  test('sin tasa vigente los bolívares no se ofrecen y el pedido responde tasa_no_disponible (nunca se adivina)', async () => {
    const u = await e.crear_usuario();
    e.tasa_fuente.cae = true;
    e.deps.tasa.olvidar();
    const p = await e.http(e.h.paquetes, 'GET', u);
    expect(p.cuerpo.metodos).toEqual(['stripe', 'paypal']);
    expect(p.cuerpo.ves).toBeUndefined();
    const r = await e.crear_pedido(u, 'pago_movil');
    expect(r.estado).toBe(503);
    expect(r.cuerpo.error.code).toBe('tasa_no_disponible');
    expect((await e.db.query<{ n: number }>('select count(*)::int as n from public.recarga_pedidos where user_id = $1', [u])).rows[0].n).toBe(0);
    e.tasa_fuente.cae = false;
    e.reloj.ahora += 31 * 60_000;
    e.deps.tasa.olvidar();
  });

  test('con RECARGAS_VES apagado (por defecto) no hay bolívares aunque haya tasa', async () => {
    const u = await e.crear_usuario();
    const antes = e.env.RECARGAS_VES;
    e.env.RECARGAS_VES = 'off';
    expect((await e.http(e.h.paquetes, 'GET', u)).cuerpo.metodos).toEqual(['stripe', 'paypal']);
    expect((await e.crear_pedido(u, 'transferencia')).cuerpo.error.code).toBe('recargas_no_disponibles');
    e.env.RECARGAS_VES = antes;
  });

  test('con tasa: lista precios en VES (techo a 2 decimales) y los métodos con datos de cobro configurados', async () => {
    const u = await e.crear_usuario();
    const p = await e.http(e.h.paquetes, 'GET', u);
    expect(p.cuerpo.metodos).toEqual(['stripe', 'paypal', 'pago_movil', 'transferencia']);
    expect(p.cuerpo.ves).toMatchObject({ tasa: '40.50', vigencia_min: 15 });
    expect(p.cuerpo.ves.precios.marinero).toBe(4010); // 0,99 USD × 40,50 = 40,095 → 40,10 VES
    expect(p.cuerpo.ves.precios.almirante).toBe(40460); // 9,99 × 40,50 = 404,595 → 404,60
    const sin_cobro = { ...e.env };
    delete e.env.VES_TRANSFERENCIA_CUENTA;
    expect((await e.http(e.h.paquetes, 'GET', u)).cuerpo.metodos).toEqual(['stripe', 'paypal', 'pago_movil']);
    Object.assign(e.env, sin_cobro);
  });

  test('cotización bloqueada: el servidor fija paquete, USD, tasa, VES y vigencia; el cliente no envía montos; no se recalcula', async () => {
    const u = await e.crear_usuario();
    const base = { paquete_id: 'marinero', metodo: 'pago_movil', idem_key: randomUUID(), terminos: '2026-12-28-borrador' };
    for (const extra of [{ ves_minor: 1 }, { tasa: '1' }, { monto_ves: 1 }]) expect((await e.http(e.h.crear, 'POST', u, { ...base, ...extra })).estado).toBe(400);
    const p = await ves(u, 'pago_movil');
    expect(p).toMatchObject({ estado: 'pendiente', usd_minor: 99 });
    expect(p.ves).toMatchObject({ ves_minor: 4010, tasa: '40.50' });
    expect(Date.parse(p.ves.vence_at) - e.reloj.ahora).toBe(15 * 60_000);
    expect(p.ves.instrucciones.banco).toBe(e.env.VES_PAGO_MOVIL_BANCO);
    expect(p.ves.codigo).toBe(p.ref.slice(0, 8).toUpperCase());
    // La tasa cambia: el pedido conserva su cotización.
    e.tasa_fuente.valor = '45';
    e.reloj.ahora += 31 * 60_000;
    const v = await e.http(e.h.estado, 'GET', u, undefined, { ref: p.ref });
    expect(v.cuerpo.ves).toMatchObject({ ves_minor: 4010, tasa: '40.50' });
    const nuevo = await ves(u, 'transferencia');
    expect(nuevo.ves).toMatchObject({ tasa: '45.00', ves_minor: 4455 });
    // Nada de lo sensible en claro en la base.
    const fila = JSON.stringify((await e.db.query('select * from public.recarga_pedidos where id = $1', [p.ref])).rows[0]);
    for (const x of ['4010', '40.5', 'marinero']) expect(fila).not.toContain(x);
    e.tasa_fuente.valor = '40.5';
    e.reloj.ahora += 31 * 60_000;
    e.deps.tasa.olvidar();
  });
});

test.describe('referencia bancaria y verificación manual protegida', () => {
  test('el usuario envía referencia y fecha: por verificar, referencia cifrada y sin acreditar nada', async () => {
    const u = await e.crear_usuario();
    const p = await ves(u);
    const ref = nueva_ref();
    const r = await enviar(u, p.ref, ref.toLowerCase());
    expect(r.estado).toBe(200);
    expect(r.cuerpo).toMatchObject({ estado: 'por_verificar', ves: { referencia_enviada: true } });
    expect(await e.saldo(u)).toBe(0);
    const fila = JSON.stringify((await e.db.query('select * from public.recarga_pedidos where id = $1', [p.ref])).rows[0]);
    expect(fila).not.toContain(ref);
    expect(fila).not.toContain(ref.toLowerCase());
    expect((await e.db.query<{ x: string }>('select ref_banco_idx as x from public.recarga_pedidos where id = $1', [p.ref])).rows[0].x).toHaveLength(43);
    // Una vez enviada no se puede reenviar otra.
    expect((await enviar(u, p.ref, nueva_ref())).cuerpo.error.code).toBe('estado_invalido');
  });

  test('referencia duplicada (también entre usuarios y con otro formato): 409; rechazada, queda libre', async () => {
    const a = await e.crear_usuario();
    const b = await e.crear_usuario();
    const pa = await ves(a);
    const ref = nueva_ref();
    expect((await enviar(a, pa.ref, ref)).estado).toBe(200);
    const pb = await ves(b);
    for (const variante of [ref, ref.toLowerCase(), `${ref.slice(0, 3)}-${ref.slice(3)}`, ` ${ref.slice(0, 2)} ${ref.slice(2)} `]) {
      const r = await enviar(b, pb.ref, variante);
      expect(r.estado, variante).toBe(409);
      expect(r.cuerpo.error.code).toBe('referencia_duplicada');
    }
    expect((await e.pedido(pb.ref)).estado).toBe('pendiente');
    // El dueño rechaza el pedido de A: la referencia queda libre (error de tecleo corregible).
    expect((await resolver({ ref: pa.ref, decision: 'rechazar' })).cuerpo).toMatchObject({ estado: 'rechazado', ya: false });
    expect((await enviar(b, pb.ref, ref)).estado).toBe(200);
  });

  test('referencia o fecha inválidas, pedido ajeno y método que no es de bolívares', async () => {
    const u = await e.crear_usuario();
    const otro = await e.crear_usuario();
    const p = await ves(u);
    for (const referencia of ['', 'ab', '***', 'x'.repeat(40), 12345 as unknown as string]) expect((await enviar(u, p.ref, referencia)).estado, String(referencia)).toBe(400);
    for (const fecha of ['2027-13-40', 'ayer', '2020-01-01', '2030-01-01', '2027-02-30']) expect((await enviar(u, p.ref, nueva_ref(), fecha)).estado, fecha).toBe(400);
    expect((await enviar(otro, p.ref, nueva_ref())).estado).toBe(404);
    expect((await e.http(e.h.ves_referencia, 'POST', u, { ref: p.ref, referencia: nueva_ref(), fecha: hoy(), monto: 5 })).estado).toBe(400);
    expect((await e.http(e.h.ves_referencia, 'POST', null, {})).estado).toBe(401);
    const s = await e.crear_pedido(u, 'stripe');
    expect((await enviar(u, s.cuerpo.ref, nueva_ref())).cuerpo.error.code).toBe('estado_invalido');
  });

  test('cotización vencida: se puede reclamar con aviso durante la ventana de reclamo; después, hay que crear otro pedido', async () => {
    const u = await e.crear_usuario();
    const p = await ves(u);
    e.reloj.ahora += 16 * 60_000; // venció (15 min)
    const vista = await e.http(e.h.estado, 'GET', u, undefined, { ref: p.ref });
    expect(vista.cuerpo.estado).toBe('expirado');
    const r = await enviar(u, p.ref, nueva_ref());
    expect(r.estado).toBe(200);
    expect(r.cuerpo).toMatchObject({ estado: 'por_verificar', aviso: 'reclamo' });
    const q = await ves(u, 'transferencia');
    e.reloj.ahora += 49 * 3_600_000;
    const tarde = await enviar(u, q.ref, nueva_ref());
    expect(tarde.estado).toBe(409);
    expect(tarde.cuerpo.error.code).toBe('cotizacion_vencida');
    e.deps.tasa.olvidar();
    e.reloj.ahora += 1000;
    e.tasa_fuente.valor = '40.5';
  });

  test('la acción del dueño exige el secreto del servidor: sin él, con uno malo o sin configurarlo no hay acceso', async () => {
    const u = await e.crear_usuario();
    const p = await por_verificar(u);
    const cuerpo = { ref: p.ref, decision: 'confirmar', monto_ves: '40.10' };
    expect((await resolver(cuerpo, {})).estado).toBe(401);
    expect((await resolver(cuerpo, { authorization: 'Bearer malo' })).estado).toBe(401);
    expect((await resolver(cuerpo, { authorization: e.env.RECARGAS_ADMIN_SECRET })).estado).toBe(401);
    const jwt_usuario = await e.http(e.h.ves_resolver, 'POST', u, cuerpo); // un usuario con sesión tampoco puede
    expect(jwt_usuario.estado).toBe(401);
    expect((await e.http(e.h.ves_pendientes, 'GET', null)).estado).toBe(401);
    expect((await e.http(e.h.ves_pendientes, 'GET', u)).estado).toBe(401);
    const s = e.env.RECARGAS_ADMIN_SECRET;
    delete e.env.RECARGAS_ADMIN_SECRET;
    expect((await resolver(cuerpo, { authorization: `Bearer ${s}` })).estado).toBe(401);
    expect((await resolver(cuerpo, { authorization: 'Bearer ' })).estado).toBe(401);
    e.env.RECARGAS_ADMIN_SECRET = s;
    expect(await e.saldo(u)).toBe(0);
    expect((await e.pedido(p.ref)).estado).toBe('por_verificar');
  });

  test('el dueño ve los pedidos por verificar sin identidad del usuario; el monto insuficiente no acredita; el suficiente sí', async () => {
    const u = await e.crear_usuario();
    const p = await por_verificar(u, 'transferencia', 'capitan'); // 4,99 × 40,50 = 202,095 → 202,10
    const lista = await e.http(e.h.ves_pendientes, 'GET', null, undefined, {}, admin());
    expect(lista.estado).toBe(200);
    const mio = lista.cuerpo.pedidos.find((x: any) => x.ref === p.ref);
    expect(mio).toMatchObject({ referencia: p.ref_banco, ves_minor: 20210, usd_minor: 499, metodo: 'transferencia', codigo: p.ref.slice(0, 8).toUpperCase() });
    expect(JSON.stringify(lista.cuerpo)).not.toContain(u);
    const corto = await resolver({ ref: p.ref, decision: 'confirmar', monto_ves: '202.09' });
    expect(corto.estado).toBe(422);
    expect(corto.cuerpo.error.code).toBe('monto_insuficiente');
    expect(await e.saldo(u)).toBe(0);
    for (const malo of [undefined, 'abc', '-5', '1e3', '0', '12.345']) expect((await resolver({ ref: p.ref, decision: 'confirmar', monto_ves: malo })).estado, String(malo)).toBe(400);
    const ok = await resolver({ ref: p.ref, decision: 'confirmar', monto_ves: '202,10' });
    expect(ok.estado).toBe(200);
    expect(ok.cuerpo).toMatchObject({ estado: 'pagado', ya: false });
    expect(await e.saldo(u)).toBe(3000);
    expect((await e.libro(u))[0]).toMatchObject({ origen: 'compra', reason: 'recarga', delta: 3000, balance_after: 3000 });
    expect((await e.http(e.h.estado, 'GET', u, undefined, { ref: p.ref })).cuerpo.estado).toBe('pagado');
  });

  test('confirmar dos veces o en paralelo acredita una sola vez; confirmar y rechazar no se pisan', async () => {
    const u = await e.crear_usuario();
    const p = await por_verificar(u);
    const cuerpo = { ref: p.ref, decision: 'confirmar', monto_ves: '50' };
    const rs = await Promise.all(Array.from({ length: 6 }, () => resolver(cuerpo)));
    for (const r of rs) expect(r.estado).toBe(200);
    expect(rs.filter((r) => r.cuerpo.ya === false)).toHaveLength(1);
    expect(await e.saldo(u)).toBe(500);
    expect((await e.libro(u)).filter((m) => m.reason === 'recarga')).toHaveLength(1);
    expect((await resolver({ ref: p.ref, decision: 'rechazar' })).estado).toBe(409); // ya pagado
    const q = await por_verificar(u, 'pago_movil');
    expect((await resolver({ ref: q.ref, decision: 'rechazar' })).estado).toBe(200);
    expect((await resolver({ ref: q.ref, decision: 'rechazar' })).cuerpo.ya).toBe(true);
    const c = await resolver({ ref: q.ref, decision: 'confirmar', monto_ves: '50' });
    expect(c.estado).toBe(409);
    expect(await e.saldo(u)).toBe(500);
    expect((await resolver({ ref: randomUUID(), decision: 'confirmar', monto_ves: '50' })).estado).toBe(404);
    // Un pedido de pasarela no se confirma por esta vía.
    const s = await e.crear_pedido(u, 'stripe');
    expect((await resolver({ ref: s.cuerpo.ref, decision: 'confirmar', monto_ves: '50' })).estado).toBe(404);
  });

  test('la tolerancia configurable admite una diferencia pequeña por comisiones bancarias', async () => {
    const u = await e.crear_usuario();
    const p = await por_verificar(u);
    e.env.VES_TOLERANCIA_PCT = '2';
    expect((await resolver({ ref: p.ref, decision: 'confirmar', monto_ves: '39.30' })).estado).toBe(200); // 40,10 − 2 % = 39,298 → 39,30
    delete e.env.VES_TOLERANCIA_PCT;
    expect(await e.saldo(u)).toBe(500);
  });

  test('verificador bancario enchufable: si encuentra el movimiento con monto suficiente acredita solo; si no, sigue por verificar', async () => {
    const u = await e.crear_usuario();
    let consultas = 0;
    e.verificador.activo = { async verificar(c) { consultas++; return { encontrado: c.referencia.startsWith('OK'), monto_minor: 99_999 }; } };
    const a = await ves(u);
    expect((await enviar(u, a.ref, 'XX12345')).cuerpo.estado).toBe('por_verificar');
    expect(await e.saldo(u)).toBe(0);
    const b = await ves(u, 'transferencia');
    expect((await enviar(u, b.ref, 'OK12345')).cuerpo.estado).toBe('pagado');
    expect(await e.saldo(u)).toBe(500);
    expect(consultas).toBe(2);
    e.verificador.activo = { async verificar() { throw new Error('banco caído'); } };
    const u2 = await e.crear_usuario();
    const c = await ves(u2, 'pago_movil');
    expect((await enviar(u2, c.ref, 'OK99999')).cuerpo.estado).toBe('por_verificar');
    e.verificador.activo = null;
  });
});

test.describe('límites más estrictos y caducidad', () => {
  test('en bolívares: 2 pedidos por día y 2 por verificar a la vez (429 con retry_after_s)', async () => {
    const u = await e.crear_usuario();
    await ves(u);
    await ves(u, 'transferencia');
    const r = await e.crear_pedido(u, 'pago_movil');
    expect(r.estado).toBe(429);
    expect(r.cuerpo.error.retry_after_s).toBeGreaterThan(0);
    // Con pedidos por verificar acumulados, tampoco se envía una tercera referencia.
    const v = await e.crear_usuario();
    const original = e.env.VES_LIMITE_DIA;
    e.env.VES_LIMITE_DIA = '5';
    e.env.RECARGAS_LIMITE_DIA = '10';
    await por_verificar(v);
    await por_verificar(v);
    const r3 = await e.crear_pedido(v, 'pago_movil');
    expect(r3.estado).toBe(429);
    if (original === undefined) delete e.env.VES_LIMITE_DIA;
    delete e.env.RECARGAS_LIMITE_DIA;
  });

  test('un pedido por verificar caduca (72 h) y la conciliación lo marca; un pagado no se toca', async () => {
    const u = await e.crear_usuario();
    const p = await por_verificar(u);
    const q = await por_verificar(u, 'transferencia');
    expect((await resolver({ ref: q.ref, decision: 'confirmar', monto_ves: '50' })).estado).toBe(200);
    e.reloj.ahora += 73 * 3_600_000;
    const r = await e.http(e.h.conciliar, 'GET', null, undefined, {}, { authorization: `Bearer ${e.env.CRON_SECRET}` });
    expect(r.estado).toBe(200);
    expect((await e.pedido(p.ref)).estado).toBe('expirado');
    expect((await e.pedido(q.ref)).estado).toBe('pagado');
    expect((await resolver({ ref: p.ref, decision: 'confirmar', monto_ves: '50' })).estado).toBe(409);
    expect(await e.saldo(u)).toBe(500);
  });

  test('la base de bolívares sigue cifrada: sin referencias, montos ni fechas en claro', async () => {
    const u = await e.crear_usuario();
    const p = await por_verificar(u);
    const volcado = JSON.stringify([
      ...(await e.db.query('select * from public.recarga_pedidos where user_id = $1', [u])).rows,
      ...(await e.db.query('select * from public.recarga_alertas')).rows,
    ]);
    for (const x of [p.ref_banco, '4010', '"fecha"']) expect(volcado).not.toContain(x);
    const r = await e.http(e.h.recibos, 'GET', u);
    expect(r.cuerpo.recibos[0]).toMatchObject({ metodo: 'pago_movil', ves_minor: 4010, usd_minor: 99 });
  });
});
