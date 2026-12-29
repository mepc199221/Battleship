import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { aplicar_migraciones, comprobar_rls_activo, como, error_de } from './harness';
import { montar_recargas, type entorno_recargas } from './recargas_dobles';

test.describe.configure({ mode: 'serial' });

let e: entorno_recargas;
test.beforeAll(async () => {
  e = await montar_recargas();
});
test.afterAll(async () => {
  await e.cerrar();
});

const tablas = ['recarga_paquetes', 'recarga_pedidos', 'recarga_eventos', 'terminos_aceptados', 'recarga_tasa', 'recarga_alertas'];
const ref_de = (r: { cuerpo: any }) => r.cuerpo.ref as string;

/** Crea un pedido de Stripe simulado y devuelve su referencia opaca y la del pago en la pasarela. */
async function pedido(u: string, paquete = 'marinero', pasarela: 'stripe' | 'paypal' = 'stripe') {
  const r = await e.crear_pedido(u, pasarela, paquete);
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  const g = pasarela === 'stripe' ? e.stripe : e.paypal;
  const externa = [...g.pagos.values()].find((p) => p.pedido_id === ref_de(r))!.ref;
  return { ref: ref_de(r), externa, cuerpo: r.cuerpo };
}

test.describe('migración 0015: esquema, RLS y permisos', () => {
  test('es idempotente, deja RLS activo y siembra los 4 paquetes en USD sin pisar cambios del dueño', async () => {
    expect(await error_de(() => aplicar_migraciones(e.db))).toBeNull();
    expect(await comprobar_rls_activo(e.db)).toBeNull();
    await e.db.query(`update public.recarga_paquetes set usd_cents = 123 where id = 'marinero'`);
    await aplicar_migraciones(e.db);
    const filas = (await e.db.query<{ id: string; anclas: number; usd: number }>(`select id, anclas_base + (anclas_base * bonus_pct) / 100 as anclas, usd_cents as usd from public.recarga_paquetes order by sort`)).rows;
    expect(filas).toEqual([
      { id: 'marinero', anclas: 500, usd: 123 }, // el cambio del dueño sobrevive a una nueva ejecución
      { id: 'contramaestre', anclas: 1350, usd: 249 },
      { id: 'capitan', anclas: 3000, usd: 499 },
      { id: 'almirante', anclas: 6500, usd: 999 },
    ]);
    await e.db.query(`update public.recarga_paquetes set usd_cents = 99 where id = 'marinero'`);
  });

  test('ningún cliente (anon ni authenticated) lee ni escribe NINGUNA tabla de recargas ni ejecuta sus funciones; service_role sí', async () => {
    const a = await e.crear_usuario();
    const p = await pedido(a);
    for (const quien of [{ rol: 'anon' as const }, { rol: 'authenticated' as const, user_id: a }]) {
      for (const t of tablas) {
        expect(await error_de(() => como(e.db, quien, `select * from public.${t}`)), `select ${t} como ${quien.rol}`).toMatch(/permission denied/);
        expect(await error_de(() => como(e.db, quien, `delete from public.${t}`)), `delete ${t}`).toMatch(/permission denied/);
      }
      expect(await error_de(() => como(e.db, quien, `update public.recarga_pedidos set estado = 'pagado' where id = '${p.ref}'`))).toMatch(/permission denied/);
      expect(await error_de(() => como(e.db, quien, `insert into public.terminos_aceptados (user_id, version) values ('${a}', 'x')`))).toMatch(/permission denied/);
      for (const f of [`rec_leer_pedido('${p.ref}')`, 'rec_leer_paquetes()', `rec_pagar('${p.ref}', '[]'::jsonb, 1, 'x', '{}'::jsonb, null, 'x')`, `rec_tasa_guardar(1, 'manual')`]) {
        expect(await error_de(() => como(e.db, quien, `select public.${f}`)), f).toMatch(/permission denied/);
      }
    }
    expect(await como(e.db, { rol: 'service_role' }, 'select count(*)::int as n from public.recarga_pedidos')).toBeTruthy();
  });
});

test.describe('apagado por defecto y claves ausentes', () => {
  test('sin RECARGAS=on o sin claves, la API responde recargas_no_disponibles y no escribe nada', async () => {
    const u = await e.crear_usuario();
    const original = { ...e.env };
    try {
      e.env.RECARGAS = 'off';
      expect((await e.http(e.h.paquetes, 'GET', u)).cuerpo.error.code).toBe('recargas_no_disponibles');
      expect((await e.crear_pedido(u)).cuerpo.error.code).toBe('recargas_no_disponibles');
      Object.assign(e.env, original, { STRIPE_SECRET_KEY: '', PAYPAL_CLIENT_SECRET: '' });
      expect((await e.http(e.h.paquetes, 'GET', u)).cuerpo.error.code).toBe('recargas_no_disponibles');
      expect((await e.crear_pedido(u, 'stripe')).cuerpo.error.code).toBe('recargas_no_disponibles');
      expect((await e.crear_pedido(u, 'paypal')).cuerpo.error.code).toBe('recargas_no_disponibles');
      Object.assign(e.env, original, { STRIPE_ENABLED: 'off' });
      const p = await e.http(e.h.paquetes, 'GET', u);
      expect(p.cuerpo.metodos).toEqual(['paypal']); // interruptor por pasarela
    } finally {
      Object.assign(e.env, original);
    }
    expect((await e.db.query<{ n: number }>('select count(*)::int as n from public.recarga_pedidos where user_id = $1', [u])).rows[0].n).toBe(0);
  });

  test('sin clave de cifrado falla cerrado (config_error) y no escribe', async () => {
    const sin = await montar_recargas({ sin_cifrado: true });
    const u = await sin.crear_usuario();
    const r = await sin.crear_pedido(u);
    expect(r.estado).toBe(500);
    expect(r.cuerpo.error.code).toBe('config_error');
    for (const t of ['recarga_pedidos', 'terminos_aceptados', 'wallet_ledger']) {
      expect((await sin.db.query<{ n: number }>(`select count(*)::int as n from public.${t}`)).rows[0].n, t).toBe(0);
    }
    await sin.cerrar();
  });
});

test.describe('paquetes y creación de pedidos', () => {
  test('lista paquetes de precio fijo del servidor (USD) y los métodos configurados; exige sesión', async () => {
    expect((await e.http(e.h.paquetes, 'GET', null)).estado).toBe(401);
    const u = await e.crear_usuario();
    const r = await e.http(e.h.paquetes, 'GET', u);
    expect(r.estado).toBe(200);
    expect(r.cuerpo.moneda).toBe('USD');
    expect(r.cuerpo.metodos).toEqual(['stripe', 'paypal']);
    expect(r.cuerpo.ves).toBeUndefined(); // bolívares apagados por defecto
    expect(r.cuerpo.paquetes).toEqual([
      { id: 'marinero', anclas: 500, bonus_pct: 0, usd_minor: 99 }, { id: 'contramaestre', anclas: 1350, bonus_pct: 8, usd_minor: 249 },
      { id: 'capitan', anclas: 3000, bonus_pct: 20, usd_minor: 499 }, { id: 'almirante', anclas: 6500, bonus_pct: 30, usd_minor: 999 },
    ]);
  });

  test('el cliente no puede enviar importes ni cantidades; términos, cuenta nueva, paquete y método se validan', async () => {
    const u = await e.crear_usuario();
    const base = { paquete_id: 'marinero', metodo: 'stripe', idem_key: randomUUID(), terminos: '2026-12-28-borrador' };
    for (const extra of [{ precio: 1 }, { anclas: 99999 }, { amount: 1 }, { usd_minor: 1 }, { moneda: 'USD' }, { qty: 2 }]) {
      const r = await e.http(e.h.crear, 'POST', u, { ...base, ...extra });
      expect(r.estado, JSON.stringify(extra)).toBe(400);
      expect(r.cuerpo.error.code).toBe('invalid_request');
    }
    expect((await e.http(e.h.crear, 'POST', u, { ...base, metodo: 'simulada' })).estado).toBe(400);
    expect((await e.http(e.h.crear, 'POST', u, { ...base, idem_key: 'no-uuid' })).estado).toBe(400);
    expect((await e.http(e.h.crear, 'POST', null, base)).estado).toBe(401);
    expect((await e.http(e.h.crear, 'GET', u)).estado).toBe(405);
    expect((await e.http(e.h.crear, 'POST', u, { ...base, paquete_id: 'inexistente' })).cuerpo.error.code).toBe('not_found');
    expect((await e.http(e.h.crear, 'POST', u, { ...base, terminos: undefined })).cuerpo.error.code).toBe('terms_required');
    expect((await e.http(e.h.crear, 'POST', u, { ...base, terminos: 'otra' })).cuerpo.error.code).toBe('terms_required');
    const nueva = await e.crear_usuario({ antiguedad_h: 2 });
    const r = await e.http(e.h.crear, 'POST', nueva, base);
    expect(r.estado).toBe(403);
    expect(r.cuerpo.error.code).toBe('account_too_new');
    expect((await e.db.query<{ n: number }>('select count(*)::int as n from public.recarga_pedidos where user_id in ($1, $2)', [u, nueva])).rows[0].n).toBe(0);
  });

  test('crea un pedido pendiente con precio del servidor, URL alojada de la pasarela, y la base no guarda nada en claro', async () => {
    const u = await e.crear_usuario();
    const idem = randomUUID();
    const r = await e.http(e.h.crear, 'POST', u, { paquete_id: 'capitan', metodo: 'stripe', idem_key: idem, terminos: '2026-12-28-borrador' });
    expect(r.estado).toBe(200);
    expect(r.cuerpo).toMatchObject({ metodo: 'stripe', estado: 'pendiente', paquete_id: 'capitan', anclas: 3000, usd_minor: 499, replay: false });
    expect(r.cuerpo.url).toMatch(/^https:\/\//);
    expect(r.cuerpo.ves).toBeUndefined();
    const fila = (await e.db.query('select * from public.recarga_pedidos where id = $1', [r.cuerpo.ref])).rows[0] as Record<string, unknown>;
    const volcado = JSON.stringify(fila);
    expect(volcado).not.toContain('capitan');
    expect(volcado).not.toContain('3000');
    expect(volcado).not.toContain('499');
    expect(volcado).not.toContain(idem);
    expect(volcado).not.toContain(r.cuerpo.url);
    expect(volcado).not.toContain('sim_');
    expect(String(fila.detalle_cifrado).startsWith('bn1.')).toBe(true);
    expect(fila.ref_pasarela_idx).toBeTruthy();
    // Aceptó los términos: solo versión y fecha.
    const t = (await e.db.query('select * from public.terminos_aceptados where user_id = $1', [u])).rows;
    expect(t).toHaveLength(1);
    expect(Object.keys(t[0] as object).sort()).toEqual(['aceptado_at', 'user_id', 'version']);
    // Un paquete cifrado de A no se abre con la clave de B.
    const b = await e.crear_usuario();
    expect(() => e.cripto_r.abrir_pedido(b, String(fila.detalle_cifrado))).toThrow();
  });

  test('doble clic o respuesta perdida con la misma clave: un solo pedido y una sola pasarela', async () => {
    const u = await e.crear_usuario();
    const cuerpo = { paquete_id: 'marinero', metodo: 'stripe', idem_key: randomUUID(), terminos: '2026-12-28-borrador' };
    const antes = e.stripe.control.creados;
    const [a, b, c] = await Promise.all([e.http(e.h.crear, 'POST', u, cuerpo), e.http(e.h.crear, 'POST', u, cuerpo), e.http(e.h.crear, 'POST', u, cuerpo)]);
    expect([a.estado, b.estado, c.estado]).toEqual([200, 200, 200]);
    expect(new Set([a.cuerpo.ref, b.cuerpo.ref, c.cuerpo.ref]).size).toBe(1);
    expect((await e.db.query<{ n: number }>('select count(*)::int as n from public.recarga_pedidos where user_id = $1', [u])).rows[0].n).toBe(1);
    expect(e.stripe.control.creados - antes).toBeLessThanOrEqual(3); // las carreras pueden crear sesiones huérfanas, nunca más pedidos
    const otra = await e.http(e.h.crear, 'POST', u, cuerpo);
    expect(otra.cuerpo.replay).toBe(true);
    expect(otra.cuerpo.ref).toBe(a.cuerpo.ref);
  });

  test('si la pasarela falla, el pedido queda fallido y el error es genérico', async () => {
    const u = await e.crear_usuario();
    e.stripe.control.falla_crear = true;
    const r = await e.crear_pedido(u);
    e.stripe.control.falla_crear = false;
    expect(r.estado).toBe(502);
    expect(r.cuerpo.error.code).toBe('pasarela_error');
    const f = (await e.db.query<{ estado: string }>('select estado from public.recarga_pedidos where user_id = $1', [u])).rows;
    expect(f.map((x) => x.estado)).toEqual(['fallido']);
  });

  test('límites antifraude: 3 por día, tope diario en USD y reincidencia; con retry_after_s', async () => {
    const u = await e.crear_usuario();
    for (let i = 0; i < 3; i++) expect((await e.crear_pedido(u)).estado).toBe(200);
    const r = await e.crear_pedido(u);
    expect(r.estado).toBe(429);
    expect(r.cuerpo.error).toMatchObject({ code: 'rate_limited' });
    expect(r.cuerpo.error.retry_after_s).toBeGreaterThan(0);
    // Tope diario en dinero: con 15 USD de tope, el segundo «almirante» (9,99) no cabe.
    const v = await e.crear_usuario();
    const original = e.env.RECARGAS_LIMITE_DIA_USD;
    e.env.RECARGAS_LIMITE_DIA_USD = '15';
    expect((await e.crear_pedido(v, 'stripe', 'almirante')).estado).toBe(200);
    expect((await e.crear_pedido(v, 'stripe', 'almirante')).estado).toBe(429);
    if (original === undefined) delete e.env.RECARGAS_LIMITE_DIA_USD;
    // Un día después ya cabe otro.
    e.reloj.ahora += 25 * 3_600_000;
    e.env.RECARGAS_LIMITE_DIA_USD = '50';
    expect((await e.crear_pedido(v, 'stripe', 'marinero')).estado).toBe(200);
    delete e.env.RECARGAS_LIMITE_DIA_USD;
  });
});

test.describe('acreditación solo por aviso firmado + consulta a la pasarela', () => {
  test('pago válido: pedido pagado, Anclas acreditadas con origen compra, y el pedido y el libro quedan cifrados', async () => {
    const u = await e.crear_usuario();
    const p = await pedido(u, 'contramaestre');
    e.stripe.pagar(p.externa);
    const r = await e.aviso('stripe', 'checkout.session.completed', p.externa);
    expect(r.estado).toBe(200);
    expect((await e.pedido(p.ref)).estado).toBe('pagado');
    expect(await e.saldo(u)).toBe(1350);
    const libro = await e.libro(u);
    expect(libro[0]).toMatchObject({ origen: 'compra', reason: 'recarga', delta: 1350, balance_after: 1350 });
    const vista = await e.http(e.h.estado, 'GET', u, undefined, { ref: p.ref });
    expect(vista.cuerpo).toMatchObject({ estado: 'pagado', anclas: 1350, usd_minor: 249 });
    const volcado = JSON.stringify([...(await e.db.query('select * from public.wallet_ledger where user_id = $1', [u])).rows, ...(await e.db.query('select * from public.recarga_pedidos where id = $1', [p.ref])).rows]);
    expect(volcado).not.toContain('1350');
    expect(volcado).not.toContain(p.externa);
  });

  test('firma inválida: 401 y no cambia nada; sin cuerpo crudo: 400; aviso de tipo desconocido: se confirma sin efecto', async () => {
    const u = await e.crear_usuario();
    const p = await pedido(u);
    e.stripe.pagar(p.externa);
    const mala = await e.aviso('stripe', 'checkout.session.completed', p.externa, { firma: '0'.repeat(64) });
    expect(mala.estado).toBe(401);
    expect(mala.cuerpo.error.code).toBe('firma_invalida');
    const sin_firma = await e.http(e.h.webhook_stripe, 'POST', null, undefined, {}, {}, '{"id":"x","tipo":"checkout.session.completed","ref":null}');
    expect(sin_firma.estado).toBe(401);
    expect((await e.http(e.h.webhook_stripe, 'POST', null, { id: 'x' })).estado).toBe(400); // cuerpo ya interpretado: no hay bytes que verificar
    expect((await e.pedido(p.ref)).estado).toBe('pendiente');
    expect(await e.saldo(u)).toBe(0);
    const { cabeceras, cuerpo } = e.stripe.evento('ignorado', null);
    expect((await e.http(e.h.webhook_stripe, 'POST', null, undefined, {}, cabeceras, cuerpo)).cuerpo).toMatchObject({ received: true, ignorado: true });
    expect((await e.http(e.h.webhook_stripe, 'GET', null)).estado).toBe(405);
  });

  test('aviso duplicado: 200 y se acredita una sola vez; otro aviso del mismo pago tampoco duplica', async () => {
    const u = await e.crear_usuario();
    const p = await pedido(u);
    e.stripe.pagar(p.externa);
    const id = `evt_${randomUUID()}`;
    expect((await e.aviso('stripe', 'checkout.session.completed', p.externa, { id })).estado).toBe(200);
    const otra = await e.aviso('stripe', 'checkout.session.completed', p.externa, { id });
    expect(otra.estado).toBe(200);
    expect(otra.cuerpo.duplicado).toBe(true);
    expect((await e.aviso('stripe', 'checkout.session.async_payment_succeeded', p.externa)).estado).toBe(200); // evento distinto, mismo pago
    expect(await e.saldo(u)).toBe(500);
    expect((await e.libro(u)).filter((m) => m.reason === 'recarga')).toHaveLength(1);
    expect((await e.db.query<{ n: number }>('select count(*)::int as n from public.recarga_eventos where pedido_id = $1', [p.ref])).rows[0].n).toBe(2);
  });

  test('doble acreditación concurrente (avisos, sondeos y conciliación en paralelo): un solo abono', async () => {
    const u = await e.crear_usuario();
    const p = await pedido(u, 'capitan');
    e.stripe.pagar(p.externa);
    e.reloj.ahora += 30_000;
    const trabajos = [
      ...Array.from({ length: 5 }, () => e.aviso('stripe', 'checkout.session.completed', p.externa)),
      ...Array.from({ length: 3 }, () => e.http(e.h.estado, 'GET', u, undefined, { ref: p.ref })),
      e.http(e.h.conciliar, 'GET', null, undefined, {}, { authorization: `Bearer ${e.env.CRON_SECRET}` }),
    ];
    const rs = await Promise.all(trabajos);
    for (const r of rs) expect([200]).toContain(r.estado);
    expect(await e.saldo(u)).toBe(3000);
    expect((await e.libro(u)).filter((m) => m.reason === 'recarga')).toHaveLength(1);
    expect((await e.pedido(p.ref)).estado).toBe('pagado');
  });

  test('importe alterado, moneda distinta o pedido distinto en la pasarela: no se acredita, queda en revisión y se alerta sin datos', async () => {
    const u = await e.crear_usuario();
    const casos: [string, { monto_minor?: number; moneda?: string; pedido?: string }][] = [
      ['importe', { monto_minor: 1 }], ['importe mayor', { monto_minor: 99_999 }], ['moneda', { moneda: 'EUR' }], ['pedido', { pedido: randomUUID() }],
    ];
    for (const [nombre, alterar] of casos) {
      const p = await pedido(u);
      e.stripe.pagar(p.externa, alterar);
      const r = await e.aviso('stripe', 'checkout.session.completed', p.externa);
      expect(r.estado, nombre).toBe(200);
      const f = await e.pedido(p.ref);
      expect(f, nombre).toEqual({ estado: 'pendiente', revision: true });
      expect(await e.saldo(u), nombre).toBe(0);
      await e.db.query(`update public.recarga_pedidos set estado = 'expirado' where id = $1`, [p.ref]); // libera el cupo diario para el siguiente caso
      e.reloj.ahora += 1000;
    }
    const alertas = (await e.db.query<{ tipo: string }>('select tipo from public.recarga_alertas')).rows.map((x) => x.tipo);
    expect(alertas).toContain('importe_o_moneda_distintos');
    expect(JSON.stringify((await e.db.query('select * from public.recarga_alertas')).rows)).not.toContain(u);
  });

  test('aviso de un pedido ajeno a la pasarela o desconocido: 200 sin efecto; el aviso de otra pasarela no toca el pedido', async () => {
    const u = await e.crear_usuario();
    const p = await pedido(u);
    e.stripe.pagar(p.externa);
    const sin_pedido = await e.aviso('stripe', 'checkout.session.completed', null, { pedido: randomUUID() });
    expect(sin_pedido.estado).toBe(200);
    const cruzado = await e.aviso('paypal', 'checkout.session.completed', null, { pedido: p.ref });
    expect(cruzado.estado).toBe(200);
    expect(await e.saldo(u)).toBe(0);
    expect((await e.pedido(p.ref)).estado).toBe('pendiente');
  });

  test('la señal del cliente no acredita: sondear antes del pago deja pendiente; el servidor consulta a la pasarela y recupera un aviso perdido', async () => {
    const u = await e.crear_usuario();
    const p = await pedido(u);
    e.reloj.ahora += 20_000;
    const antes = await e.http(e.h.estado, 'GET', u, undefined, { ref: p.ref });
    expect(antes.cuerpo.estado).toBe('pendiente');
    expect(await e.saldo(u)).toBe(0);
    e.stripe.pagar(p.externa); // se pagó pero el aviso nunca llegó
    const despues = await e.http(e.h.estado, 'GET', u, undefined, { ref: p.ref });
    expect(despues.cuerpo.estado).toBe('pagado');
    expect(await e.saldo(u)).toBe(500);
    // El estado no revela pedidos ajenos ni inexistentes de forma distinguible.
    const otro = await e.crear_usuario();
    const ajeno = await e.http(e.h.estado, 'GET', otro, undefined, { ref: p.ref });
    const inexistente = await e.http(e.h.estado, 'GET', otro, undefined, { ref: randomUUID() });
    expect([ajeno.estado, inexistente.estado]).toEqual([404, 404]);
    expect(ajeno.cuerpo).toEqual(inexistente.cuerpo);
    expect((await e.http(e.h.estado, 'GET', otro, undefined, { ref: 'x' })).estado).toBe(400);
    expect((await e.http(e.h.estado, 'GET', otro, undefined, { ref: p.ref, extra: '1' })).estado).toBe(400);
  });

  test('eventos fuera de orden: reembolsado llega antes que aprobado → se resuelve por el estado real y nunca se acredita', async () => {
    const u = await e.crear_usuario();
    const p = await pedido(u);
    e.stripe.pagar(p.externa);
    e.stripe.reembolsar(p.externa); // para cuando llega el primer aviso, la pasarela ya lo reembolsó
    expect((await e.aviso('stripe', 'charge.refunded', p.externa)).estado).toBe(200);
    expect((await e.pedido(p.ref)).estado).toBe('reembolsado');
    expect((await e.aviso('stripe', 'checkout.session.completed', p.externa)).estado).toBe(200); // el «aprobado» tardío
    expect((await e.pedido(p.ref)).estado).toBe('reembolsado');
    expect(await e.saldo(u)).toBe(0);
    expect((await e.libro(u)).filter((m) => m.reason.startsWith('recarga'))).toHaveLength(0);
  });

  test('reembolso con saldo suficiente: se descuenta lo comprado y queda en el libro (origen reembolso)', async () => {
    const u = await e.crear_usuario();
    const p = await pedido(u);
    e.stripe.pagar(p.externa);
    await e.aviso('stripe', 'checkout.session.completed', p.externa);
    expect(await e.saldo(u)).toBe(500);
    e.stripe.reembolsar(p.externa);
    await e.aviso('stripe', 'charge.refunded', p.externa);
    expect((await e.pedido(p.ref)).estado).toBe('reembolsado');
    expect(await e.saldo(u)).toBe(0);
    expect((await e.libro(u)).slice(0, 2).map((m) => [m.origen, m.reason, m.delta])).toEqual([['reembolso', 'recarga_reembolso', -500], ['compra', 'recarga', 500]]);
    await e.aviso('stripe', 'charge.refunded', p.externa, {}); // repetido: no resta dos veces
    expect(await e.saldo(u)).toBe(0);
  });

  test('contracargo con Anclas ya gastadas: saldo negativo (deuda) que bloquea compras y recargas; las ganadas la cubren; artículos no se retiran', async () => {
    const u = await e.crear_usuario();
    const p = await pedido(u);
    e.stripe.pagar(p.externa);
    await e.aviso('stripe', 'checkout.session.completed', p.externa);
    const compra = await e.http(e.art.comprar, 'POST', u, { item_id: 'radio', qty: 2, idem_key: randomUUID() }); // 400 Anclas
    expect(compra.estado).toBe(200);
    expect(await e.saldo(u)).toBe(100);
    e.stripe.contracargo(p.externa);
    await e.aviso('stripe', 'charge.dispute.created', p.externa);
    expect((await e.pedido(p.ref)).estado).toBe('contracargo');
    expect(await e.saldo(u)).toBe(-400);
    expect((await e.libro(u))[0]).toMatchObject({ origen: 'ajuste', reason: 'recarga_contracargo', delta: -500, balance_after: -400 });
    expect((await e.http(e.art.inventario, 'GET', u)).cuerpo.items).toEqual([{ item_id: 'radio', qty: 2 }]); // el artículo se queda
    expect((await e.http(e.art.comprar, 'POST', u, { item_id: 'reparacion', qty: 1, idem_key: randomUUID() })).cuerpo.error.code).toBe('insufficient_funds');
    const nuevo = await e.crear_pedido(u);
    expect(nuevo.estado).toBe(403);
    expect(nuevo.cuerpo.error.code).toBe('deuda_pendiente');
    const bono = await e.http(e.art.bonificacion, 'POST', u);
    expect(bono.estado).toBe(200);
    expect(await e.saldo(u)).toBe(-375); // lo ganado paga primero la deuda
  });

  test('reincidencia: dos contracargos bloquean las recargas para revisión manual', async () => {
    const u = await e.crear_usuario();
    for (let i = 0; i < 2; i++) {
      await e.dar_anclas(u, 600);
      const p = await pedido(u);
      e.stripe.pagar(p.externa);
      await e.aviso('stripe', 'checkout.session.completed', p.externa);
      e.stripe.contracargo(p.externa);
      await e.aviso('stripe', 'charge.dispute.created', p.externa);
      e.reloj.ahora += 1000;
    }
    await e.dar_anclas(u, 5000);
    expect(await e.saldo(u)).toBeGreaterThan(0);
    const r = await e.crear_pedido(u);
    expect(r.estado).toBe(403);
    expect(r.cuerpo.error.code).toBe('recargas_bloqueadas');
  });

  test('pedido expirado: caduca a los 60 min y, si se paga tarde, se acredita una vez tras verificar', async () => {
    const u = await e.crear_usuario();
    const p = await pedido(u);
    e.reloj.ahora += 61 * 60_000;
    const v = await e.http(e.h.estado, 'GET', u, undefined, { ref: p.ref });
    expect(v.cuerpo.estado).toBe('expirado');
    expect(v.cuerpo.url).toBeUndefined();
    await e.http(e.h.conciliar, 'GET', null, undefined, {}, { authorization: `Bearer ${e.env.CRON_SECRET}` });
    expect((await e.pedido(p.ref)).estado).toBe('expirado');
    e.stripe.pagar(p.externa);
    await e.aviso('stripe', 'checkout.session.completed', p.externa);
    expect((await e.pedido(p.ref)).estado).toBe('pagado');
    expect(await e.saldo(u)).toBe(500);
    await e.aviso('stripe', 'checkout.session.completed', p.externa);
    expect(await e.saldo(u)).toBe(500);
  });

  test('pago fallido o sesión expirada en la pasarela cambian el estado sin tocar saldo', async () => {
    const u = await e.crear_usuario();
    const p = await pedido(u);
    e.stripe.fallar(p.externa);
    await e.aviso('stripe', 'checkout.session.async_payment_failed', p.externa);
    expect((await e.pedido(p.ref)).estado).toBe('fallido');
    const q = await pedido(u);
    e.stripe.expirar(q.externa);
    await e.aviso('stripe', 'checkout.session.expired', q.externa);
    expect((await e.pedido(q.ref)).estado).toBe('expirado');
    expect(await e.saldo(u)).toBe(0);
  });

  test('apagar RECARGAS corta las ventas pero no los avisos de cobros ya hechos (reembolsos)', async () => {
    const u = await e.crear_usuario();
    const p = await pedido(u);
    e.stripe.pagar(p.externa);
    await e.aviso('stripe', 'checkout.session.completed', p.externa);
    e.env.RECARGAS = 'off';
    e.stripe.reembolsar(p.externa);
    expect((await e.aviso('stripe', 'charge.refunded', p.externa)).estado).toBe(200);
    e.env.RECARGAS = 'on';
    expect((await e.pedido(p.ref)).estado).toBe('reembolsado');
  });

  test('PayPal usa el mismo camino: aviso verificado, consulta y acreditación única', async () => {
    const u = await e.crear_usuario();
    const p = await pedido(u, 'marinero', 'paypal');
    e.paypal.pagar(p.externa);
    expect((await e.aviso('paypal', 'CHECKOUT.ORDER.APPROVED', p.externa)).estado).toBe(200);
    expect((await e.aviso('paypal', 'PAYMENT.CAPTURE.COMPLETED', p.externa)).estado).toBe(200);
    expect(await e.saldo(u)).toBe(500);
  });
});

test.describe('conciliación diaria', () => {
  const cron = () => ({ authorization: `Bearer ${e.env.CRON_SECRET}` });

  test('sin secreto, con secreto equivocado o sin CRON_SECRET configurado: 401', async () => {
    expect((await e.http(e.h.conciliar, 'GET', null)).estado).toBe(401);
    expect((await e.http(e.h.conciliar, 'GET', null, undefined, {}, { authorization: 'Bearer incorrecto' })).estado).toBe(401);
    expect((await e.http(e.h.conciliar, 'GET', null, undefined, {}, { authorization: e.env.CRON_SECRET })).estado).toBe(401);
    const antes = e.env.CRON_SECRET;
    delete e.env.CRON_SECRET;
    expect((await e.http(e.h.conciliar, 'GET', null, undefined, {}, { authorization: 'Bearer ' })).estado).toBe(401);
    expect((await e.http(e.h.conciliar, 'GET', null, undefined, {}, { authorization: `Bearer ${antes}` })).estado).toBe(401);
    e.env.CRON_SECRET = antes;
    expect((await e.http(e.h.conciliar, 'GET', null, undefined, {}, cron())).estado).toBe(200);
  });

  test('webhook perdido: acredita una sola vez tras verificar; una segunda conciliación no cambia nada', async () => {
    const u = await e.crear_usuario();
    const p = await pedido(u);
    e.stripe.pagar(p.externa); // sin aviso
    const r = await e.http(e.h.conciliar, 'GET', null, undefined, {}, cron());
    expect(r.cuerpo.acreditados).toBeGreaterThanOrEqual(1);
    expect(await e.saldo(u)).toBe(500);
    const r2 = await e.http(e.h.conciliar, 'POST', null, undefined, {}, cron());
    expect(r2.cuerpo.acreditados).toBe(0);
    expect(await e.saldo(u)).toBe(500);
    expect(JSON.stringify(r.cuerpo)).not.toContain(u);
  });

  test('reembolso no avisado y pago sin pedido nuestro: se corrige o se alerta sin datos personales', async () => {
    const u = await e.crear_usuario();
    const p = await pedido(u);
    e.stripe.pagar(p.externa);
    await e.aviso('stripe', 'checkout.session.completed', p.externa);
    e.stripe.reembolsar(p.externa); // aviso perdido
    // Pago que la pasarela conoce pero del que no hay pedido.
    const huerfano = `sim_${randomUUID()}`;
    e.stripe.pagos.set(huerfano, { ref: huerfano, pedido_id: randomUUID(), monto_minor: 99, moneda: 'USD', estado: 'pagado', parcial: false, cobrado_minor: 99, cobrado_moneda: 'USD', pedido_en_pasarela: randomUUID() });
    const antes = (await e.db.query<{ n: number }>(`select count(*)::int as n from public.recarga_alertas where tipo = 'pago_sin_pedido'`)).rows[0].n;
    const r = await e.http(e.h.conciliar, 'GET', null, undefined, {}, cron());
    expect(r.cuerpo.revertidos).toBeGreaterThanOrEqual(1);
    expect((await e.pedido(p.ref)).estado).toBe('reembolsado');
    expect(await e.saldo(u)).toBe(0);
    const despues = (await e.db.query<{ n: number }>(`select count(*)::int as n from public.recarga_alertas where tipo = 'pago_sin_pedido'`)).rows[0].n;
    expect(despues).toBeGreaterThanOrEqual(antes + 1);
    e.stripe.pagos.delete(huerfano);
  });

  test('pedido pagado sin asiento y saldo distinto de la suma del libro: alerta y NO corrige', async () => {
    const u = await e.crear_usuario();
    const p = await pedido(u);
    e.stripe.pagar(p.externa);
    await e.aviso('stripe', 'checkout.session.completed', p.externa);
    // Manipulación directa de la base: el saldo cifrado ya no coincide con el libro.
    const { cargar_estado } = await import('../../api/_lib/artefactos/servicio');
    const { estado } = await cargar_estado(e.deps.art, u);
    await e.db.query('update public.wallets set saldo_cifrado = $1 where user_id = $2', [e.cripto.sellar_estado(u, { ...estado, s: estado.s + 7 }), u]);
    const r = await e.http(e.h.conciliar, 'GET', null, undefined, {}, cron());
    expect(r.estado).toBe(200);
    expect(r.cuerpo.saldos_revisados).toBeGreaterThanOrEqual(1);
    expect((await e.db.query<{ n: number }>(`select count(*)::int as n from public.recarga_alertas where tipo = 'saldo_no_cuadra'`)).rows[0].n).toBeGreaterThanOrEqual(1);
    expect(await e.saldo(u)).toBe(507); // no se corrigió solo
    // Pedido «pagado» sin asiento en el libro.
    const q = await pedido(u);
    await e.db.query(`update public.recarga_pedidos set estado = 'pagado' where id = $1`, [q.ref]);
    const r2 = await e.http(e.h.conciliar, 'GET', null, undefined, {}, cron());
    expect(r2.cuerpo.sin_asiento).toBeGreaterThanOrEqual(1);
  });
});

test.describe('recibos', () => {
  test('el historial muestra solo lo propio, con importes descifrados para su dueño', async () => {
    const u = await e.crear_usuario();
    const otro = await e.crear_usuario();
    const p = await pedido(u, 'almirante');
    await pedido(otro, 'marinero');
    e.stripe.pagar(p.externa);
    await e.aviso('stripe', 'checkout.session.completed', p.externa);
    const r = await e.http(e.h.recibos, 'GET', u);
    expect(r.estado).toBe(200);
    expect(r.cuerpo.recibos).toHaveLength(1);
    expect(r.cuerpo.recibos[0]).toMatchObject({ ref: p.ref, estado: 'pagado', paquete_id: 'almirante', anclas: 6500, usd_minor: 999, metodo: 'stripe' });
    expect(JSON.stringify(r.cuerpo)).not.toContain(otro);
    expect((await e.http(e.h.recibos, 'GET', null)).estado).toBe(401);
  });
});
