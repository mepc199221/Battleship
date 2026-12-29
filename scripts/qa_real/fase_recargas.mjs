// Fase de RECARGAS contra QA (usuarios desechables qa_rec_*, borrados al final). NO ejecutar contra producción.
// Sin claves reales de pasarelas y sin dinero: con RECARGAS apagada comprueba que nada acredita, que los avisos sin firma se rechazan,
// que lo del dueño exige su secreto y que el cuerpo crudo no rompe el resto de acciones. Luego simula, con la base real de QA y la
// cripto local (como fase_artefactos), la acreditación idempotente con una pasarela simulada EN MEMORIA.
// Regla de datos sensibles: no se imprimen ids, saldos, claves ni secretos; solo PASS/FAIL.
import { BASE, BYPASS, SUPABASE_URL, api, borrar_usuario, check, clave_aleatoria, crear_usuario, resumen, sql } from './lib.mjs';
import { randomUUID, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

if (/battleship-online-roan/i.test(BASE) && !process.env.QA_PERMITIR_PROD) { console.error('Rechazado: parece producción.'); process.exit(2); }

// La maestra de cifrado se toma de .env solo para la parte local; nunca se imprime.
for (const l of readFileSync(new URL('../../.env', import.meta.url), 'utf8').split(/\r?\n/)) {
  const m = /^(CIFRADO_MAESTRA(?:_\d+)?)=(.*)$/.exec(l);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
}

const ids = [];
const respuestas = []; // todo el texto recibido, para buscar fugas al final
async function usuario(n) {
  const clave = clave_aleatoria(); const u = `qa_rec_${n}${Math.random().toString(36).slice(2, 5)}`; // ≤ 14 caracteres
  const c = await crear_usuario(u, clave); if (!c.id) throw new Error('no se pudo crear usuario'); ids.push(c.id);
  const l = await api('POST', '/api/auth/login', { cuerpo: { usuario: u, clave } });
  return { id: c.id, token: l.datos.access_token };
}

/** Petición con cuerpo crudo (sin pasar por JSON.stringify) y cabeceras a medida; devuelve estado y texto. */
async function cruda(metodo, ruta, { token, cabeceras = {}, cuerpo } = {}) {
  const headers = { ...cabeceras };
  if (BYPASS) headers['x-vercel-protection-bypass'] = BYPASS;
  if (token) headers.authorization = `Bearer ${token}`;
  const r = await fetch(BASE + ruta, { method: metodo, headers, body: cuerpo });
  const texto = await r.text();
  respuestas.push(texto);
  let datos = null; try { datos = JSON.parse(texto); } catch { datos = { _texto: texto.slice(0, 120) }; }
  return { status: r.status, datos, texto };
}
const json = (m, r, o = {}) => cruda(m, `/api/artefactos/${r}`, { ...o, cabeceras: { 'content-type': 'application/json', ...(o.cabeceras ?? {}) }, cuerpo: o.cuerpo === undefined ? undefined : JSON.stringify(o.cuerpo) });
const codigo = (r) => r.datos?.error?.code;
const sin_5xx_crudo = (r) => r.status < 500 || (r.status === 503 && /^(recargas|tasa)_no_disponibles?$/.test(codigo(r) ?? ''));

async function saldo(u) { const r = await json('GET', 'saldo', { token: u.token }); return r.datos?.balance; }
async function contar_recargas(u) {
  const f = await sql(`select (select count(*) from public.recarga_pedidos where user_id='${u.id}')::int p, (select count(*) from public.recarga_eventos where user_id='${u.id}')::int e, (select count(*) from public.wallet_ledger where user_id='${u.id}' and reason like 'recarga%')::int l`);
  return `${f[0].p}/${f[0].e}/${f[0].l}`;
}

try {
  const a = await usuario('a');
  console.log('### Estado de recargas en QA (apagadas)');
  // Con RECARGAS apagada, ningún método de pago está disponible: la API lo declara y nada se puede crear.
  const sd = await json('GET', 'recarga_paquetes', { token: a.token });
  check('apagadas: recarga_paquetes con sesión responde "no disponible" (código estable, sin 500/502/504)', sin_5xx_crudo(sd) && codigo(sd) === 'recargas_no_disponibles', `${sd.status} ${codigo(sd)}`);
  check('apagadas: la respuesta de "no disponible" no lleva paquetes ni métodos', !('paquetes' in (sd.datos ?? {})) && !('metodos' in (sd.datos ?? {})));

  console.log('### Acceso sin sesión');
  check('recarga_paquetes sin sesión: 401', (await json('GET', 'recarga_paquetes')).status === 401);
  check('recarga_crear sin sesión: 401', (await json('POST', 'recarga_crear', { cuerpo: { paquete_id: 'marinero', metodo: 'stripe', idem_key: randomUUID() } })).status === 401);
  check('recarga_estado sin sesión: 401', (await json('GET', `recarga_estado?ref=${randomUUID()}`)).status === 401);
  check('recarga_recibos sin sesión: 401', (await json('GET', 'recarga_recibos')).status === 401);
  check('recarga_ves_referencia sin sesión: 401', (await json('POST', 'recarga_ves_referencia', { cuerpo: { ref: randomUUID(), referencia: '123456', fecha: '2026-12-28' } })).status === 401);

  console.log('### Con sesión y recargas apagadas: nada se crea ni acredita');
  const antes = await saldo(a); const conteo0 = await contar_recargas(a);
  for (const metodo of ['stripe', 'paypal', 'pago_movil', 'transferencia']) {
    const r = await json('POST', 'recarga_crear', { token: a.token, cuerpo: { paquete_id: 'marinero', metodo, idem_key: randomUUID(), terminos: '2026-12-28-borrador' } });
    check(`recarga_crear (${metodo}) rechazado sin 500/502/504`, sin_5xx_crudo(r) && codigo(r) === 'recargas_no_disponibles', `${r.status} ${codigo(r)}`);
  }
  const rc = await json('POST', 'recarga_crear', { token: a.token, cuerpo: { paquete_id: 'marinero', metodo: 'stripe', idem_key: randomUUID(), anclas: 999999, usd_minor: 1 } });
  check('recarga_crear con importes del cliente: 400 (el cliente no envía importes)', rc.status === 400, `${rc.status} ${codigo(rc)}`);
  const rr = await json('POST', 'recarga_ves_referencia', { token: a.token, cuerpo: { ref: randomUUID(), referencia: '123456789', fecha: '2026-12-28' } });
  check('recarga_ves_referencia rechazado (apagado) sin 500/502/504', sin_5xx_crudo(rr) && [400, 403, 404, 503].includes(rr.status), `${rr.status} ${codigo(rr)}`);
  const re = await json('GET', `recarga_estado?ref=${randomUUID()}`, { token: a.token });
  check('recarga_estado de un pedido inexistente: 404 sin pistas', re.status === 404 && codigo(re) === 'not_found', `${re.status} ${codigo(re)}`);
  const rb = await json('GET', 'recarga_recibos', { token: a.token });
  check('recarga_recibos vacío para el usuario nuevo', rb.status === 200 && Array.isArray(rb.datos?.recibos) && rb.datos.recibos.length === 0, `${rb.status}`);
  check('el método incorrecto da 405 (GET a recarga_crear)', (await json('GET', 'recarga_crear', { token: a.token })).status === 405);

  console.log('### Acciones del dueño sin su secreto (RECARGAS_ADMIN_SECRET no existe en QA)');
  const falsos = [undefined, 'Bearer ', 'Bearer null', 'Bearer undefined', `Bearer ${randomBytes(24).toString('hex')}`, 'Basic eHg6eHg=', `Bearer ${a.token}`];
  const cuerpos_admin = { ves_pendientes: ['GET', undefined], ves_resolver: ['POST', { ref: randomUUID(), decision: 'confirmar', monto_ves: '100' }], conciliar: ['GET', undefined] };
  for (const [accion, [metodo, cuerpo]] of Object.entries(cuerpos_admin)) {
    const accion_ruta = accion === 'conciliar' ? 'recarga_conciliar' : `recarga_${accion}`;
    const rs = [];
    for (const auth of falsos) rs.push(await json(metodo, accion_ruta, { cuerpo, cabeceras: auth ? { authorization: auth } : {} }));
    check(`${accion_ruta}: 401/403 con ${falsos.length} variantes de secreto (incluida una sesión de usuario real)`, rs.every((r) => r.status === 401 || r.status === 403), rs.map((r) => r.status).join(','));
    const iguales = new Set(rs.map((r) => JSON.stringify(r.datos))).size === 1;
    check(`${accion_ruta}: misma respuesta en todas las variantes (sin pista de por qué)`, iguales);
  }
  const rcp = await json('POST', 'recarga_conciliar', { cabeceras: { authorization: `Bearer ${randomBytes(16).toString('hex')}` }, cuerpo: {} });
  check('recarga_conciliar por POST sin secreto: 401/403', rcp.status === 401 || rcp.status === 403, `${rcp.status}`);
  const rcr = await cruda('GET', '/api/artefactos/recarga_conciliar', { cabeceras: { 'x-vercel-cron': '1', 'user-agent': 'vercel-cron/1.0' } });
  check('recarga_conciliar con cabeceras que imitan al cron (sin secreto): 401', rcr.status === 401, `${rcr.status}`);
  const rvs = await json('POST', 'recarga_ves_resolver', { token: a.token, cuerpo: { ref: randomUUID(), decision: 'confirmar', monto_ves: '100' } });
  check('recarga_ves_resolver con sesión de jugador (sin ser el dueño): no acredita (401/403)', rvs.status === 401 || rvs.status === 403, `${rvs.status}`);

  console.log('### Webhooks sin firma o con firma inválida');
  const cuerpo_evento = JSON.stringify({ id: `evt_${randomUUID()}`, type: 'checkout.session.completed', data: { object: { id: 'cs_test_x', client_reference_id: randomUUID(), payment_status: 'paid' } } });
  const variantes = [
    ['sin firma', {}, cuerpo_evento],
    ['firma Stripe inválida', { 'stripe-signature': `t=${Math.floor(Date.now() / 1000)},v1=${'0'.repeat(64)}` }, cuerpo_evento],
    ['cabeceras PayPal inválidas', { 'paypal-transmission-id': randomUUID(), 'paypal-transmission-sig': 'AAAA', 'paypal-transmission-time': new Date().toISOString(), 'paypal-cert-url': 'https://evil.invalid/cert.pem', 'paypal-auth-algo': 'SHA256withRSA' }, cuerpo_evento],
    ['cuerpo vacío', { 'stripe-signature': 't=1,v1=00' }, ''],
    ['JSON roto', { 'stripe-signature': 't=1,v1=00' }, '{"id":'],
    ['cuerpo enorme (>1 MB)', { 'stripe-signature': 't=1,v1=00' }, '{"x":"' + 'a'.repeat(1_100_000) + '"}'],
  ];
  for (const pasarela of ['stripe', 'paypal']) {
    const rs = [];
    for (const [nombre, cab, cuerpo] of variantes) {
      const r = await cruda('POST', `/api/artefactos/recarga_webhook_${pasarela}`, { cabeceras: { 'content-type': 'application/json', ...cab }, cuerpo });
      rs.push([nombre, r]);
    }
    check(`webhook ${pasarela}: rechaza las ${variantes.length} variantes (400/401/403/413, o 503 "no disponible" si la pasarela no tiene claves) y nunca 200`, rs.every(([, r]) => r.status !== 200 && (r.status < 500 || (r.status === 503 && codigo(r) === 'recargas_no_disponibles'))), rs.map(([n, r]) => `${n}:${r.status}`).join(' '));
    check(`webhook ${pasarela}: ninguna variante da 500 (error no controlado)`, rs.every(([, r]) => r.status !== 500 && r.status !== 502 && r.status !== 504), rs.map(([, r]) => r.status).join(','));
    check(`webhook ${pasarela}: GET no permitido (405)`, (await cruda('GET', `/api/artefactos/recarga_webhook_${pasarela}`)).status === 405);
  }
  const despues = await saldo(a); const conteo1 = await contar_recargas(a);
  check('los avisos falsos no acreditaron: saldo igual antes y después', antes === despues, 'cambió el saldo');
  check('los avisos falsos no crearon pedidos, eventos ni asientos de recarga', conteo0 === conteo1 && conteo1 === '0/0/0', conteo1);
  const hay_global = await sql(`select (select count(*) from public.recarga_pedidos where estado='pagado' and creado_at > now() - interval '15 minutes')::int n`);
  check('ningún pedido pagado nuevo en toda la base durante la prueba', hay_global[0].n === 0, hay_global[0].n);

  console.log('### El cuerpo crudo del webhook no rompe las demás acciones de artefactos');
  const cat = await json('GET', 'catalogo', { token: a.token });
  check('catálogo 200 con artículos', cat.status === 200 && cat.datos?.items?.length > 5, `${cat.status}`);
  check('saldo 200 con balance numérico', typeof (await saldo(a)) === 'number');
  const inv = await json('GET', 'inventario', { token: a.token });
  check('inventario 200', inv.status === 200 && Array.isArray(inv.datos?.items), `${inv.status}`);
  const caro = cat.datos.items.reduce((m, i) => (i.price > m.price ? i : m), cat.datos.items[0]);
  const cp = await json('POST', 'comprar', { token: a.token, cuerpo: { item_id: caro.id, qty: 1, idem_key: randomUUID() } });
  check('comprar (POST con JSON) sigue interpretando el cuerpo: 402 por falta de saldo, no 400', cp.status === 402, `${cp.status} ${codigo(cp)}`);
  const cj = await json('POST', 'comprar', { token: a.token, cuerpo: undefined, cabeceras: {} });
  check('comprar sin cuerpo: 400 controlado (no 500)', cj.status === 400, `${cj.status}`);
  const cx = await cruda('POST', '/api/artefactos/comprar', { token: a.token, cabeceras: { 'content-type': 'application/json' }, cuerpo: '{"item_id":' });
  check('comprar con JSON roto: 400 controlado (no 500)', cx.status === 400, `${cx.status}`);
  const bo = await json('POST', 'bonificacion', { token: a.token, cuerpo: {} });
  check('bonificación (POST {}) sigue funcionando: 200', bo.status === 200 && bo.datos?.amount > 0, `${bo.status}`);
  check('ruta desconocida: 404', (await json('GET', 'recarga_inventada', { token: a.token })).status === 404);

  console.log('### Cron de conciliación');
  check('cron sin secreto: 401', (await json('GET', 'recarga_conciliar')).status === 401);

  console.log('### Fugas en las respuestas recibidas');
  const todo = respuestas.join('\n');
  const patrones = [
    ['claves Stripe (sk_/rk_/whsec_/pk_)', /\b(sk|rk|pk)_(test|live)_[A-Za-z0-9]+|whsec_[A-Za-z0-9]+/],
    ['claves PayPal o JWT (eyJ...)', /eyJ[A-Za-z0-9_-]{10,}/],
    ['paquetes de cifrado (bn1.)', /bn1\./],
    ['rastros de pila o rutas del servidor', /\bat .*\.(ts|js):\d+|node_modules|\/var\/task/],
    ['nombres de variables de entorno', /RECARGAS_ADMIN_SECRET|CRON_SECRET|CIFRADO_MAESTRA|STRIPE_|PAYPAL_|SERVICE_ROLE/],
    ['datos de cobro (banco, cuenta, teléfono, documento)', /"(banco|cuenta|telefono|documento|titular)"/],
  ];
  for (const [n, re] of patrones) check(`ninguna respuesta filtra: ${n}`, !re.test(todo));
  check('ninguna respuesta contiene el id interno del usuario', !todo.includes(a.id));
  check('ninguna respuesta contiene el correo técnico ni el nombre de pruebas', !/jugadores\.interno|@/.test(todo));
} finally {
  for (const id of ids) await borrar_usuario(id).catch(() => {});
  ids.length = 0;
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Parte local: acreditación idempotente con la base real de QA, la cripto real y una pasarela simulada en memoria.
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
console.log('### Acreditación idempotente (base de QA + cripto local + pasarela simulada)');
const dir = mkdtempSync(join(tmpdir(), 'qa_rec_'));
const entrada = join(dir, 'entrada.mjs');
const raiz = fileURLToPath(new URL('../../', import.meta.url)).replace(/\\/g, '/');
writeFileSync(entrada, `
export { crear_handlers_recargas } from ${JSON.stringify(raiz + 'api/_lib/recargas/servicio.ts')};
export { crear_pasarela_simulada } from ${JSON.stringify(raiz + 'api/_lib/recargas/pasarela_simulada.ts')};
export { crear_cripto_recargas } from ${JSON.stringify(raiz + 'api/_lib/recargas/cripto.ts')};
export { almacen_recargas_por_rpc } from ${JSON.stringify(raiz + 'api/_lib/recargas/almacen_rpc.ts')};
export { crear_cripto } from ${JSON.stringify(raiz + 'api/_lib/artefactos/cripto.ts')};
export { almacen_artefactos_por_rpc } from ${JSON.stringify(raiz + 'api/_lib/artefactos/almacen_rpc.ts')};
`);
const salida = join(dir, 'lib.mjs');
execFileSync('npx', ['esbuild', entrada, '--bundle', '--platform=node', '--format=esm', `--outfile=${salida}`, '--log-level=error'], { stdio: 'inherit', shell: true });
const L = await import('file:///' + salida.replace(/\\/g, '/'));

// rpc de la base real de QA vía la API de gestión (equivale a cliente_admin().rpc: argumentos con nombre).
const lit = (v) => (v === null || v === undefined ? 'null' : typeof v === 'number' || typeof v === 'boolean' ? String(v) : `$q$${typeof v === 'string' ? v : JSON.stringify(v)}$q$`);
const rpc = async (funcion, args) => {
  const lista = Object.entries(args).map(([k, v]) => `${k} => ${lit(v)}`).join(', ');
  const f = await sql(`select public.${funcion}(${lista}) as r`).catch((e) => { throw Object.assign(new Error(String(e.message)), { code: /40001|conflicto de versi/.test(e.message) ? '40001' : undefined }); });
  return f[0]?.r ?? null;
};
const art = { almacen: L.almacen_artefactos_por_rpc(rpc), cripto: L.crear_cripto(), ahora: () => Date.now() };
const almacen = L.almacen_recargas_por_rpc(rpc);
const cr = L.crear_cripto_recargas();
const sim = L.crear_pasarela_simulada(randomBytes(16).toString('hex'));
const secreto_admin = randomBytes(24).toString('hex');
const entorno = { RECARGAS: 'on', RECARGAS_VES: 'on', RECARGAS_ADMIN_SECRET: secreto_admin, VES_TOLERANCIA_PCT: '0' };
const h = L.crear_handlers_recargas({
  almacen, art, cripto: cr, env: () => entorno, ahora: () => Date.now(), uuid: () => randomUUID(),
  tasa: { disponible: async () => null, obtener: async () => { throw new Error('sin tasa'); } },
  obtener_pasarela: (m) => (m === 'simulada' ? sim.pasarela : null),
});

async function nuevo_pedido_sim(u, paquete = { id: 'marinero', anclas: 500, usd: 99 }) {
  const id = randomUUID(); const ahora = Date.now();
  const det = { paquete_id: paquete.id, anclas: paquete.anclas, usd_minor: paquete.usd, moneda: 'USD' };
  await almacen.crear_pedido({ id, user_id: u.id, metodo: 'simulada', idem_idx: cr.indice_idem(u.id, randomUUID()), creado_ms: ahora, expira_ms: ahora + 3_600_000, detalle_cifrado: cr.sellar_pedido(u.id, det) });
  const co = await sim.pasarela.crear_checkout({ pedido_id: id, anclas: det.anclas, monto_minor: det.usd_minor, moneda: 'USD', expira_ms: ahora + 3_600_000, url_exito: 'x', url_cancelacion: 'x' });
  det.ref_externa = co.ref_externa; det.url = co.url;
  await almacen.actualizar_detalle({ id, user_id: u.id, detalle_cifrado: cr.sellar_pedido(u.id, det), ref_idx: cr.indice_pasarela(u.id, co.ref_externa) });
  return { id, ref: co.ref_externa };
}
const saldo_db = async (u) => { const f = (await sql(`select saldo_cifrado from public.wallets where user_id='${u.id}'`))[0]; return { paquete: f?.saldo_cifrado ?? '', n: f ? art.cripto.abrir_estado(u.id, f.saldo_cifrado).s : 0 }; };
const asientos = async (u) => (await sql(`select count(*)::int n from public.wallet_ledger where user_id='${u.id}' and reason='recarga'`))[0].n;
function resp() { const r = { st: 0, cuerpo: null, status(c) { r.st = c; return r; }, json(b) { r.cuerpo = b; return r; }, setHeader() {} }; return r; }
const llamar = async (handler, metodo, auth, body) => { const r = resp(); await handler({ method: metodo, headers: auth ? { authorization: `Bearer ${auth}` } : {}, body, query: {} }, r); return r; };

try {
  const c = await usuario('c');
  const s0 = await saldo_db(c);
  check('monedero inicial en cero', s0.n === 0);

  // 1) Un mismo pago confirmado y consultado varias veces, en serie.
  const p1 = await nuevo_pedido_sim(c);
  sim.pagar(p1.ref);
  const r1 = await h.sincronizar(p1.id);
  const r2 = await h.sincronizar(p1.id);
  const r3 = await h.sincronizar(p1.id);
  check('primera confirmación acredita', r1 === 'acreditado', r1);
  check('confirmaciones repetidas no acreditan otra vez', r2 === 'nada' && r3 === 'nada', `${r2},${r3}`);
  let s = await saldo_db(c);
  check('saldo = Anclas del paquete una sola vez', s.n === 500, 'saldo distinto');
  check('el saldo se guarda cifrado (paquete bn1., sin entero en claro)', /^bn1\./.test(s.paquete) && !/\b500\b/.test(s.paquete));
  check('un solo asiento de recarga en el libro', (await asientos(c)) === 1);

  // 2) Cinco confirmaciones simultáneas del mismo pedido.
  const p2 = await nuevo_pedido_sim(c, { id: 'contramaestre', anclas: 1350, usd: 249 });
  sim.pagar(p2.ref);
  const rs = await Promise.all(Array.from({ length: 5 }, () => h.sincronizar(p2.id).catch((e) => `err:${e?.code ?? 'x'}`)));
  check('5 avisos simultáneos: exactamente uno acredita', rs.filter((x) => x === 'acreditado').length === 1, rs.join(','));
  check('5 avisos simultáneos: ninguno explota con error no controlado', rs.every((x) => !String(x).startsWith('err:') || x === 'err:conflict'), rs.join(','));
  if (rs.some((x) => x === 'err:conflict')) await h.sincronizar(p2.id); // un perdedor del compare-and-swap reintenta y ve "ya pagado"
  s = await saldo_db(c);
  check('5 avisos simultáneos: el saldo sube una sola vez (500 + 1350)', s.n === 1850, 'saldo distinto');
  check('5 avisos simultáneos: dos asientos de recarga en total', (await asientos(c)) === 2);
  check('saldo sigue cifrado bn1. tras la concurrencia', /^bn1\./.test(s.paquete));

  // 3) La misma referencia de pago de la pasarela en otro pedido no se acredita.
  const p3 = await nuevo_pedido_sim(c);
  sim.pagar(p3.ref);
  sim.pagos.get(p3.ref).ref = p1.ref; // la pasarela "informa" la misma referencia de pago que el pedido 1
  const rd = await h.sincronizar(p3.id).then((x) => `ok:${x}`).catch(() => 'rechazado');
  s = await saldo_db(c);
  check('la misma referencia de pago en otro pedido no acredita (rechazada o ignorada)', rd !== 'ok:acreditado' && s.n === 1850, rd);
  check('tras el intento duplicado siguen 2 asientos y saldo cifrado', (await asientos(c)) === 2 && /^bn1\./.test(s.paquete));

  // 4) Importe alterado en la pasarela: a revisión, nunca acredita.
  const p4 = await nuevo_pedido_sim(c);
  sim.pagar(p4.ref, { monto_minor: 1 });
  check('importe distinto al pedido: va a revisión y no acredita', (await h.sincronizar(p4.id)) === 'revision' && (await saldo_db(c)).n === 1850);

  // 5) Bolívares: confirmación del dueño, una sola vez, y referencia bancaria única.
  const ves = async (referencia) => {
    const id = randomUUID(); const ahora = Date.now();
    const det = { paquete_id: 'marinero', anclas: 500, usd_minor: 99, moneda: 'USD', ves: { ves_minor: 400000, tasa_micro: 40_000_000, tasa_ts: ahora, margen_bps: 0, vence_ms: ahora + 900_000 } };
    await almacen.crear_pedido({ id, user_id: c.id, metodo: 'pago_movil', idem_idx: cr.indice_idem(c.id, randomUUID()), creado_ms: ahora, expira_ms: ahora + 900_000, detalle_cifrado: cr.sellar_pedido(c.id, det) });
    const nuevo = { ...det, ves: { ...det.ves, referencia, fecha: '2026-12-28', enviado_ms: ahora, reclamo: false } };
    const r = await almacen.ves_enviar_ref({ id, user_id: c.id, ref_idx: cr.indice_banco(`pago_movil|${referencia}`), detalle_cifrado: cr.sellar_pedido(c.id, nuevo), expira_ms: ahora + 3_600_000, desde: ['pendiente', 'expirado'] });
    return { id, r };
  };
  const refb = String(Date.now()).slice(-9);
  const v1 = await ves(refb);
  check('bolívares: pedido pasa a por_verificar con su referencia', 'ok' in v1.r);
  const v2 = await ves(refb);
  check('bolívares: la misma referencia bancaria en otro pedido se rechaza', v2.r.error === 'referencia_duplicada', JSON.stringify(v2.r));
  const sin = await llamar(h.ves_resolver, 'POST', 'secreto-equivocado', { ref: v1.id, decision: 'confirmar', monto_ves: '4000' });
  check('bolívares: confirmar con secreto equivocado → 401 y no acredita', sin.st === 401 && (await saldo_db(c)).n === 1850, `${sin.st}`);
  const corto = await llamar(h.ves_resolver, 'POST', secreto_admin, { ref: v1.id, decision: 'confirmar', monto_ves: '1' });
  check('bolívares: monto insuficiente → 422 y no acredita', corto.st === 422 && (await saldo_db(c)).n === 1850, `${corto.st}`);
  const ok1 = await llamar(h.ves_resolver, 'POST', secreto_admin, { ref: v1.id, decision: 'confirmar', monto_ves: '4000' });
  const ok2 = await llamar(h.ves_resolver, 'POST', secreto_admin, { ref: v1.id, decision: 'confirmar', monto_ves: '4000' });
  const par = await Promise.all([1, 2, 3].map(() => llamar(h.ves_resolver, 'POST', secreto_admin, { ref: v1.id, decision: 'confirmar', monto_ves: '4000' })));
  check('bolívares: el dueño confirma → acredita una vez', ok1.st === 200 && ok1.cuerpo?.estado === 'pagado' && ok1.cuerpo?.ya === false, `${ok1.st} ${JSON.stringify(ok1.cuerpo)}`);
  check('bolívares: confirmar otra vez (y 3 en paralelo) responde "ya" sin acreditar de nuevo', ok2.cuerpo?.ya === true && par.every((p) => p.st === 200 || p.st === 409), `${ok2.st} ${par.map((p) => p.st)}`);
  s = await saldo_db(c);
  check('bolívares: saldo final = 500 + 1350 + 500 (sin dobles abonos)', s.n === 2350, 'saldo distinto');
  check('bolívares: 3 asientos de recarga y saldo cifrado bn1.', (await asientos(c)) === 3 && /^bn1\./.test(s.paquete));
  const pend = await llamar(h.ves_pendientes, 'GET', secreto_admin);
  check('ves_pendientes con el secreto no expone identidad del usuario', pend.st === 200 && !JSON.stringify(pend.cuerpo).includes(c.id) && !/user_id/.test(JSON.stringify(pend.cuerpo)), `${pend.st}`);
  // Lo que ve el jugador por la API de QA coincide con la base (la maestra local es la de QA): el saldo acreditado se descifra allí.
  const via_api = await saldo(c);
  check('la API desplegada de QA descifra y muestra el saldo acreditado (misma clave maestra)', via_api === 2350, 'distinto');
  // Conciliación local (con un CRON_SECRET inventado solo para esta prueba): sin el secreto se niega; con él, saldo y libro cuadran.
  const no = await llamar(h.conciliar, 'GET', 'otro-secreto');
  entorno.CRON_SECRET = randomBytes(16).toString('hex');
  const q = "select count(*)::int n from public.recarga_alertas where tipo in ('saldo_no_cuadra','pagado_sin_asiento','asiento_inconsistente')";
  const ya_alertas = (await sql(q))[0].n;
  const con = await llamar(h.conciliar, 'GET', entorno.CRON_SECRET);
  const nuevas = (await sql(q))[0].n;
  check('conciliación local: 401 sin el secreto del cron', no.st === 401, String(no.st));
  check('conciliación local con secreto: 200, sin pagos sin asiento ni saldos que no cuadran', con.st === 200 && con.cuerpo?.sin_asiento === 0 && nuevas === ya_alertas, con.st + ' ' + JSON.stringify(con.cuerpo));
  check('el saldo de la base sigue cifrado bn1. tras la conciliación', /^bn1\./.test((await saldo_db(c)).paquete));
} finally {
  for (const id of ids) await borrar_usuario(id).catch(() => {});
}
resumen();
