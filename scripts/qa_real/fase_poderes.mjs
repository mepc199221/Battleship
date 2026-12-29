// QA real de Escudo y poderes elementales (Fase 2 de artefactos) contra el entorno QA. Usuarios desechables `qa_pod_*` (<= 14 caracteres),
// borrados en try/finally. Ejecutar con `node --env-file=.env` (clave de cifrado del monedero). QA_POD_SOLO_COMPRA=1 solo prueba la compra. NO ejecutar contra producción. Máximo 10 partidas de historia (aquí se abren 5; una espera común de ~50 s por la regla del 80 %).
// Regla de datos sensibles: no se imprimen ids, saldos ni claves; solo PASS/FAIL.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { ANON, BASE, BYPASS, DOMINIO, SUPABASE_URL, api, borrar_usuario, check, clave_aleatoria, crear_usuario, dormir, resumen, sql } from './lib.mjs';

if (/battleship-online-roan\.vercel\.app|battleship-online\.vercel\.app/i.test(BASE) || !/-qa\./.test(BASE)) {
  console.error('Rechazado: QA_BASE_URL debe ser el entorno QA.');
  process.exit(2);
}
const PAIS = 'Afghanistan'; // nivel 1 (60 s), desbloqueado al empezar
const ids = [];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qa_pod_'));
const raiz = fileURLToPath(new URL('../../', import.meta.url));

// ---------- módulos del repo empaquetados con esbuild (motor de historia, catálogo y cifrado del monedero) ----------
const { build } = await import('esbuild');
async function empaquetar(nombre, contenido) {
  const entrada = path.join(tmp, `${nombre}.ts`);
  fs.writeFileSync(entrada, contenido);
  const salida = path.join(tmp, `${nombre}.mjs`);
  await build({ entryPoints: [entrada], bundle: true, format: 'esm', platform: 'node', outfile: salida, logLevel: 'error' });
  return import(pathToFileURL(salida).href);
}
const ruta_ts = (r) => JSON.stringify(path.join(raiz, r));
const M = await empaquetar('motor', `export * from ${ruta_ts('src/engine/historia/index.ts')};\nexport * from ${ruta_ts('src/engine/historia/bot.ts')};\n`);
const CAT = await empaquetar('catalogo', `export * from ${ruta_ts('src/engine/artefactos/catalogo.ts')};\n`);
const { crear_cripto } = await empaquetar('cripto', `export * from ${ruta_ts('api/_lib/artefactos/cripto.ts')};\n`);

/** Partida local del bot. `equipo` = claves del motor (escudo, fuego...); `usar` = el bot también gasta el equipo. */
function bot(semilla, equipo, usar) {
  const sim = new M.Simulacion(semilla, 1, equipo);
  while (!sim.terminada && sim.paso_n < 20000) {
    if (usar) M.bot_usar_equipo(sim);
    M.bot_jugar(sim, 0);
    sim.paso();
  }
  return { disparos: sim.registro_disparos, carriles: sim.registro_carriles, usos: sim.registro_usos, res: sim.resultado() };
}

// ---------- HTTP y usuarios ----------
const json = (metodo, ruta, token, cuerpo) => api(metodo, ruta, { token, cuerpo });
const sesion = async (u, clave) => {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'content-type': 'application/json' }, body: JSON.stringify({ email: `${u}@${DOMINIO}`, password: clave }) });
  const j = await r.json();
  if (!j.access_token) throw new Error('sin sesión');
  return j.access_token;
};
async function usuario(x) {
  const clave = clave_aleatoria();
  const u = `qa_pod_${x}_${Math.random().toString(36).replace(/[^a-z]/g, '').padEnd(3, 'q').slice(0, 3)}`;
  if (u.length > 14) throw new Error('nombre largo');
  const c = await crear_usuario(u, clave);
  if (!c.id) throw new Error(`no se pudo crear ${x}`);
  ids.push(c.id);
  const token = await sesion(u, clave);
  await json('POST', '/api/artefactos/bonificacion', token, {}); // el primer asiento (bonificación diaria) crea el monedero; luego se siembra el saldo
  return { id: c.id, token };
}
const cripto = crear_cripto();
async function sembrar(u, cantidad) {
  const f = (await sql(`select version, saldo_cifrado from public.wallets where user_id = '${u.id}'`))[0];
  if (!f) return false;
  const e = cripto.abrir_estado(u.id, f.saldo_cifrado);
  const nuevo = cripto.sellar_estado(u.id, { ...e, s: cantidad });
  return (await sql(`select public.art_cas('${u.id}'::uuid, ${f.version}, '${nuevo}') as ok`))[0]?.ok === true;
}
const comprar = (u, item_id, qty = 1) => json('POST', '/api/artefactos/comprar', u.token, { item_id, qty, idem_key: randomUUID() });
const saldo = async (u) => (await json('GET', '/api/artefactos/saldo', u.token)).datos?.balance;
const inv = async (u) => Object.fromEntries(((await json('GET', '/api/artefactos/inventario', u.token)).datos?.items ?? []).map((i) => [i.item_id, i.qty]));
const inicio = async (u, equipo) => {
  const r = await json('POST', '/api/historia/inicio', u.token, { country: PAIS, ...(equipo ? { equipo } : {}) });
  if (r.status === 200) { u.run = r.datos.run_id; u.seed = r.datos.seed; u.t0 = Date.now(); }
  return r;
};
const fin = (u, cuerpo) => json('POST', '/api/historia/fin', u.token, { run_id: u.run, eventos: [], ...cuerpo });
const estado_run = async (id) => (await sql(`select status from public.story_runs where id = '${id}'`))[0]?.status;
const filas_runs = async (u) => Number((await sql(`select count(*)::int as n from public.story_runs where user_id = '${u.id}'`))[0].n);
const ids_poderes = ['escudo', 'poder_fuego', 'poder_hielo', 'poder_rayo', 'poder_corrosion'];

try {
  console.log('Preparando usuarios desechables…');
  const U = {};
  for (const x of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) U[x] = await usuario(x);

  // ═══ 1. Catálogo ═══
  console.log('\n### 1. Catálogo');
  const cat = await json('GET', '/api/artefactos/catalogo', U.a.token);
  const items = cat.datos?.items ?? [];
  check('catálogo 200 con 17 ítems', cat.status === 200 && items.length === 17, `${cat.status} n=${items.length}`);
  check('catálogo local (catalogo.ts) tiene 17 ítems', CAT.catalogo.length === 17, String(CAT.catalogo.length));
  const dif = CAT.catalogo.filter((l) => { const s = items.find((i) => i.id === l.id); return !s || s.price !== l.price || s.kind !== l.kind; }).map((l) => l.id);
  check('mismos ids, precios y tipo que src/engine/artefactos/catalogo.ts', dif.length === 0 && items.every((i) => CAT.item_por_id(i.id)), dif.join(','));
  for (const id of ids_poderes) check(`catálogo: ${id} precio ${CAT.item_por_id(id).price} y solo historia`, items.find((i) => i.id === id)?.price === CAT.item_por_id(id).price && JSON.stringify(items.find((i) => i.id === id)?.modes) === '["historia"]', JSON.stringify(items.find((i) => i.id === id)));

  // ═══ 2. Compra ═══
  console.log('\n### 2. Compra de escudo y poderes');
  check('siembra de saldo (a: 8000, alcanza para los 5 + stock máximo del Rayo)', await sembrar(U.a, 8000));
  for (const id of ids_poderes) {
    const antes = await saldo(U.a);
    const r = await comprar(U.a, id);
    const despues = await saldo(U.a);
    check(`compra ${id}: 200, cobra exactamente ${CAT.item_por_id(id).price}`, r.status === 200 && r.datos?.ok === true && antes - despues === CAT.item_por_id(id).price, `${r.status} ${JSON.stringify(r.datos).slice(0, 100)}`);
  }
  const invA = await inv(U.a);
  check('inventario de a: 1 unidad de cada uno de los 5', ids_poderes.every((i) => invA[i] === 1), JSON.stringify(invA));
  { // idempotencia y límites de compra
    const k = randomUUID();
    const r1 = await json('POST', '/api/artefactos/comprar', U.a.token, { item_id: 'poder_hielo', qty: 1, idem_key: k });
    const r2 = await json('POST', '/api/artefactos/comprar', U.a.token, { item_id: 'poder_hielo', qty: 1, idem_key: k });
    check('reintento con la misma idem_key: replay, sin doble cobro', r1.status === 200 && r2.status === 200 && r2.datos.replay === true && r2.datos.balance === r1.datos.balance, `${r1.status} ${r2.status}`);
    check('poder_hielo: 2 unidades en inventario (stock máx. 10)', (await inv(U.a)).poder_hielo === 2);
    const c = await json('POST', '/api/artefactos/comprar', U.a.token, { item_id: 'poder_rayo', qty: 5, idem_key: randomUUID() });
    check('poder_rayo: superar el stock máx. (1 + 5 > 5) → 409', c.status === 409, `${c.status} ${JSON.stringify(c.datos).slice(0, 100)}`);
  }
  if (process.env.QA_POD_SOLO_COMPRA) throw new Error('FIN_ANTICIPADO'); // solo la parte de compra (sin abrir partidas)
  check('sin saldo: comprar poder_fuego → 402 y no entrega nada', (await comprar(U.f, 'poder_fuego')).status === 402 && !(await inv(U.f)).poder_fuego);
  check('comprar un ítem inexistente → 404', (await comprar(U.a, 'poder_inexistente')).status === 404);

  // siembra del resto de usuarios con lo justo
  check('siembra b/c/d/e', (await Promise.all([sembrar(U.b, 1550), sembrar(U.c, 250), sembrar(U.d, 900), sembrar(U.e, 400)])).every(Boolean));
  check('b compra hielo y rayo', (await comprar(U.b, 'poder_hielo')).status === 200 && (await comprar(U.b, 'poder_rayo')).status === 200);
  check('c compra escudo', (await comprar(U.c, 'escudo')).status === 200);
  check('d compra rayo', (await comprar(U.d, 'poder_rayo')).status === 200);
  check('e compra fuego', (await comprar(U.e, 'poder_fuego')).status === 200);
  // ═══ 3. Límites del equipo en inicio (no abren partida) ═══
  console.log('\n### 3. Límites del equipo en historia/inicio');
  const L = (n, equipo, cod, estado = 422) => inicio(U.f, equipo).then((r) => check(`inicio [${n}] → ${estado} ${cod}`, r.status === estado && r.datos?.error?.code === cod, `${r.status} ${JSON.stringify(r.datos).slice(0, 100)}`));
  await L('5 unidades (2 reparación + 2 radio + escudo)', [{ item_id: 'reparacion', qty: 2 }, { item_id: 'radio', qty: 2 }, { item_id: 'escudo', qty: 1 }], 'loadout_invalid');
  await L('2 unidades del mismo poder (fuego x2)', [{ item_id: 'poder_fuego', qty: 2 }], 'loadout_invalid');
  await L('2 unidades de escudo', [{ item_id: 'escudo', qty: 2 }], 'loadout_invalid');
  await L('3 entre escudo y poderes (escudo + fuego + hielo)', [{ item_id: 'escudo', qty: 1 }, { item_id: 'poder_fuego', qty: 1 }, { item_id: 'poder_hielo', qty: 1 }], 'loadout_invalid');
  await L('4 poderes distintos', ['poder_fuego', 'poder_hielo', 'poder_rayo', 'poder_corrosion'].map((item_id) => ({ item_id, qty: 1 })), 'loadout_invalid');
  await L('mismo id repetido en dos líneas', [{ item_id: 'poder_fuego', qty: 1 }, { item_id: 'poder_fuego', qty: 1 }], 'loadout_invalid');
  await L('qty 0', [{ item_id: 'escudo', qty: 0 }], 'loadout_invalid');
  await L('qty negativa', [{ item_id: 'escudo', qty: -1 }], 'loadout_invalid');
  await L('qty fraccionaria', [{ item_id: 'escudo', qty: 1.5 }], 'loadout_invalid');
  await L('qty como texto', [{ item_id: 'escudo', qty: '1' }], 'loadout_invalid');
  await L('ítem no equipable (cosmético)', [{ item_id: 'pint_carbon', qty: 1 }], 'loadout_invalid');
  await L('ítem inexistente', [{ item_id: 'poder_nuclear', qty: 1 }], 'loadout_invalid');
  await L('campo extra en la línea', [{ item_id: 'escudo', qty: 1, precio: 0 }], 'loadout_invalid');
  await L('equipo no es array', { item_id: 'escudo', qty: 1 }, 'loadout_invalid');
  await L('límites cumplidos (reparación x2 + escudo + fuego = 4) pero sin posesión', [{ item_id: 'reparacion', qty: 2 }, { item_id: 'escudo', qty: 1 }, { item_id: 'poder_fuego', qty: 1 }], 'not_owned', 403);
  await L('escudo + fuego (límite 2 poderes) sin posesión', [{ item_id: 'escudo', qty: 1 }, { item_id: 'poder_fuego', qty: 1 }], 'not_owned', 403);
  check('ninguno de esos rechazos creó una partida ni descontó equipo', (await filas_runs(U.f)) === 0 && Object.keys(await inv(U.f)).length === 0);
  { // a posee todo, pero los límites siguen valiendo
    const r = await inicio(U.g, [{ item_id: 'poder_fuego', qty: 2 }]);
    check('con saldo y sin existencias, 2 del mismo poder sigue siendo 422', r.status === 422 && r.datos?.error?.code === 'loadout_invalid');
  }

  // ═══ 4. Doble gasto concurrente ═══
  console.log('\n### 4. Doble gasto concurrente');
  {
    check('siembra g: 500 (alcanza para UN poder_fuego de 400)', await sembrar(U.g, 500));
    const rs = await Promise.all(Array.from({ length: 8 }, () => comprar(U.g, 'poder_fuego')));
    const ok = rs.filter((r) => r.status === 200).length;
    const fin_s = await saldo(U.g);
    const q = (await inv(U.g)).poder_fuego ?? 0;
    check('8 compras simultáneas con saldo para 1: exactamente 1 aceptada', ok === 1, `ok=${ok} estados=${rs.map((r) => r.status).join(',')}`);
    check('el resto se rechaza con 4xx claro (402/409), sin 5xx', rs.every((r) => r.status === 200 || [402, 409].includes(r.status)), rs.map((r) => r.status).join(','));
    check('saldo nunca negativo y cuadra (500 - 400 = 100)', fin_s === 100, `saldo=${fin_s}`);
    check('inventario: exactamente 1 unidad', q === 1, String(q));
    const k = randomUUID();
    const rr = await Promise.all(Array.from({ length: 4 }, () => json('POST', '/api/artefactos/comprar', U.b.token, { item_id: 'escudo', qty: 1, idem_key: k })));
    check('4 compras concurrentes con la misma idem_key (b): exactamente 1 escudo cobrado', (await inv(U.b)).escudo === 1 && (await saldo(U.b)) === 0 && rr.every((r) => r.status < 500), rr.map((r) => r.status).join(','));
  }

  // ═══ 5. Inicio válido con equipo + aislamiento ═══
  console.log('\n### 5. historia/inicio con equipo válido y aislamiento');
  const ini = await Promise.all([
    inicio(U.a, [{ item_id: 'escudo', qty: 1 }, { item_id: 'poder_fuego', qty: 1 }]),
    inicio(U.b, [{ item_id: 'poder_hielo', qty: 1 }, { item_id: 'poder_rayo', qty: 1 }]),
    inicio(U.c, [{ item_id: 'escudo', qty: 1 }]),
    inicio(U.d, [{ item_id: 'poder_rayo', qty: 1 }]),
    inicio(U.e, [{ item_id: 'poder_fuego', qty: 1 }]),
  ]);
  check('5 partidas abiertas con equipo (inicio 200)', ini.every((r) => r.status === 200), ini.map((r) => r.status).join(','));
  const T_ULT = Date.now();
  {
    const ia = await inv(U.a);
    check('inicio descuenta atómicamente lo declarado (a: escudo 0, fuego 0; hielo, rayo, corrosión intactos)', !ia.escudo && !ia.poder_fuego && ia.poder_hielo === 2 && ia.poder_rayo === 1 && ia.poder_corrosion === 1, JSON.stringify(ia));
    check('b: hielo y rayo descontados', !(await inv(U.b)).poder_hielo && !(await inv(U.b)).poder_rayo);
    const ib = await inv(U.b);
    check('aislamiento: b no ve ítems de a (fuego/corrosión)', !ib.poder_fuego && !ib.poder_corrosion);
    check('aislamiento: c no ve nada de b ni de a', !(await inv(U.c)).poder_hielo && !(await inv(U.c)).poder_rayo);
    const cr2 = await json('POST', '/api/historia/fin', U.b.token, { run_id: U.a.run, eventos: [] });
        check('cierre ajeno bien formado → 404 y la partida de a sigue en_curso', cr2.status === 404 && (await estado_run(U.a.run)) === 'en_curso', `${cr2.status}`);
    const r = await json('POST', '/api/historia/inicio', U.f.token, { country: PAIS, equipo: [{ item_id: 'poder_corrosion', qty: 1 }] });
    check('f no puede equipar el corrosión de a (403 not_owned)', r.status === 403 && r.datos?.error?.code === 'not_owned', `${r.status}`);
    for (const t of ['inventory', 'wallets', 'story_run_items']) {
      const x = await fetch(`${SUPABASE_URL}/rest/v1/${t}?select=*`, { headers: { apikey: ANON, authorization: `Bearer ${U.b.token}` } });
      const j = await x.json().catch(() => []);
      const ajeno = Array.isArray(j) && j.some((f) => f.user_id === U.a.id || f.user_id === U.c.id);
      check(`PostgREST ${t}: b no lee filas ajenas (status ${x.status < 400 ? 'ok' : x.status})`, !ajeno, '');
    }
    const w = await fetch(`${SUPABASE_URL}/rest/v1/wallets?select=*`, { headers: { apikey: ANON, authorization: `Bearer ${U.b.token}` } });
    check('PostgREST wallets: sin lectura directa para usuarios', w.status >= 400 || ((await w.json().catch(() => [])).length === 0));
    const esc = await fetch(`${SUPABASE_URL}/rest/v1/inventory`, { method: 'POST', headers: { apikey: ANON, authorization: `Bearer ${U.b.token}`, 'content-type': 'application/json' }, body: JSON.stringify({ user_id: U.b.id, item_id: 'poder_rayo', qty: 5 }) });
    check('PostgREST inventory: no se puede insertar equipo gratis', esc.status >= 400, String(esc.status));
  }

  // ═══ 6. Partidas locales (bot) ═══
  const sinEquipo = bot(U.b.seed, undefined, false);
  const conEquipoSinUsar = bot(U.b.seed, { hielo: 1, rayo: 1 }, false);
  const bA = bot(U.a.seed, { escudo: 1, fuego: 1 }, true);
  console.log(`\n(local) a: ${bA.res.completada ? 'completada' : bA.res.derrota ? 'derrota' : 'inválida'}, usos=${bA.usos.map((u) => u.item).join('+') || 'ninguno'}`);
  check('motor local: llevar equipo sin usarlo no cambia el resultado (control)', JSON.stringify(sinEquipo.res) === JSON.stringify(conEquipoSinUsar.res));

  const necesario = Math.max(0.8 * bA.res.duracion_ms, 0.8 * conEquipoSinUsar.res.duracion_ms, 49_500) + 1500;
  const falta = necesario - (Date.now() - T_ULT);
  if (falta > 0) { console.log(`(esperando ${Math.ceil(falta / 1000)} s para superar el 80 % de la ruta)`); await dormir(falta); }

  // ═══ 7. fin con usos válidos ═══
  console.log('\n### 7. fin con usos válidos: acepta y devuelve lo no usado');
  const usados_a = (it) => bA.usos.filter((u) => u.item === it).length;
  const ra = await fin(U.a, { eventos: bA.disparos, carril: bA.carriles, usos: bA.usos });
  check('a (escudo+fuego, bot los usa): fin 200', ra.status === 200 && ['completada', 'derrota'].includes(ra.datos?.status), `${ra.status} ${JSON.stringify(ra.datos).slice(0, 160)}`);
  check('el servidor reproduce el resultado local con poderes (mismo score y estrellas)', ra.datos?.score === Math.round(bA.res.puntos) && ra.datos?.stars === bA.res.estrellas, `srv=${ra.datos?.score}/${ra.datos?.stars} local=${Math.round(bA.res.puntos)}/${bA.res.estrellas}`);
  { // devueltos = declarado - usado
    const dev = ra.datos?.anclas?.devueltos ?? {};
    const esp = { escudo: 1 - usados_a('escudo'), poder_fuego: 1 - usados_a('fuego') };
    const ok = Object.entries(esp).every(([k, v]) => (dev[k] ?? 0) === v);
    check(`devuelve lo no usado (esperado escudo ${esp.escudo}, fuego ${esp.poder_fuego})`, ok, JSON.stringify(dev));
    const ia = await inv(U.a);
    check('inventario final de a = lo no usado (+ lo no declarado intacto)', (ia.escudo ?? 0) === esp.escudo && (ia.poder_fuego ?? 0) === esp.poder_fuego && ia.poder_hielo === 2 && ia.poder_rayo === 1 && ia.poder_corrosion === 1, JSON.stringify(ia));
  }
  const rb = await fin(U.b, { eventos: conEquipoSinUsar.disparos, carril: conEquipoSinUsar.carriles, usos: [] });
  check('b (hielo+rayo sin usar): fin 200', rb.status === 200, `${rb.status} ${JSON.stringify(rb.datos).slice(0, 160)}`);
  check('b: devuelve las 2 unidades sin usar', rb.datos?.anclas?.devueltos?.poder_hielo === 1 && rb.datos?.anclas?.devueltos?.poder_rayo === 1, JSON.stringify(rb.datos?.anclas?.devueltos));
  { const ib = await inv(U.b); check('b: inventario recupera hielo y rayo', ib.poder_hielo === 1 && ib.poder_rayo === 1, JSON.stringify(ib)); }
  check('b: llevar poderes sin usarlos no altera la puntuación ni las estrellas (igual que sin equipo)', rb.datos?.score === Math.round(sinEquipo.res.puntos) && rb.datos?.stars === sinEquipo.res.estrellas, `srv=${rb.datos?.score}/${rb.datos?.stars} local_sin_equipo=${Math.round(sinEquipo.res.puntos)}/${sinEquipo.res.estrellas}`);
  check('reenviar el cierre de a → 409 run_closed y no devuelve dos veces', await (async () => {
    const r = await fin(U.a, { eventos: bA.disparos, carril: bA.carriles, usos: bA.usos });
    const ia = await inv(U.a);
    return r.status === 409 && r.datos?.error?.code === 'run_closed' && (ia.escudo ?? 0) === 1 - usados_a('escudo');
  })());

  // ═══ 8. Usos imposibles ═══
  console.log('\n### 8. Usos imposibles → 422 invalid_run, sin devolver equipo');
  const imposible = async (n, u, cuerpo, declarado) => {
    const antes = await inv(u);
    const r = await fin(u, cuerpo);
    const despues = await inv(u);
    const sin_dev = !/devueltos/.test(JSON.stringify(r.datos)) && !r.datos?.anclas;
    const igual = declarado.every((k) => (despues[k] ?? 0) === (antes[k] ?? 0));
    check(`${n}: 422 invalid_run`, r.status === 422 && r.datos?.error?.code === 'invalid_run', `${r.status} ${JSON.stringify(r.datos).slice(0, 120)}`);
    check(`${n}: no devuelve el equipo (respuesta sin devueltos, inventario sin cambios)`, sin_dev && igual, JSON.stringify({ sin_dev, antes, despues }).slice(0, 150));
    check(`${n}: la partida queda inválida`, (await estado_run(u.run)) === 'invalida');
  };
  await imposible('poder sin declarar (fuego con solo escudo)', U.c, { usos: [{ t: 5000, item: 'fuego' }] }, ['escudo']);
  await imposible('Rayo fuera de rango (x=5)', U.d, { usos: [{ t: 5000, item: 'rayo', x: 5, y: 0 }] }, ['poder_rayo']);
  await imposible('Fuego repetido en el mismo t', U.e, { usos: [{ t: 5000, item: 'fuego' }, { t: 5000, item: 'fuego' }] }, ['poder_fuego']);

  // ═══ 9. Ranking y conquista ═══
  console.log('\n### 9. Ranking y conquista con poderes');
  {
    const pa = await json('GET', '/api/historia/progreso', U.a.token);
    const rk = await json('GET', '/api/historia/ranking', U.a.token);
    const esp = ra.datos?.conquistado === true;
    check('conquista de a coincide con el motor local', ra.datos?.conquistado === bA.res.completada, `srv=${ra.datos?.conquistado} local=${bA.res.completada}`);
    check('progreso de a: puntos_totales = puntuación de la partida con poderes (el equipo no suma ni resta)', pa.datos?.puntos_totales === (esp ? Math.round(bA.res.puntos) : 0), `${pa.datos?.puntos_totales}`);
    check('ranking: me.puntos_totales coincide con progreso', rk.status === 200 && (rk.datos?.me?.puntos_totales ?? 0) === pa.datos?.puntos_totales, JSON.stringify(rk.datos?.me));
    const claves = new Set((rk.datos?.entries ?? []).flatMap((e) => Object.keys(e)));
    check('ranking solo expone campos públicos (sin equipo, inventario ni saldo)', [...claves].every((k) => ['rank', 'nickname', 'puntos_totales', 'estrellas_totales', 'conquistados', 'is_me'].includes(k)), [...claves].join(','));
    const pc = await json('GET', '/api/historia/progreso', U.c.token);
    const pd = await json('GET', '/api/historia/progreso', U.d.token);
    check('una partida inválida con poderes NO conquista ni suma puntos (c, d)', pc.datos?.puntos_totales === 0 && pd.datos?.puntos_totales === 0 && pc.datos?.conquistados_total === 0 && pd.datos?.conquistados_total === 0, JSON.stringify([pc.datos?.puntos_totales, pd.datos?.puntos_totales]));
    const pb = await json('GET', '/api/historia/progreso', U.b.token);
    check('b conquista igual que sin equipo (progreso = puntuación sin equipo)', pb.datos?.puntos_totales === (sinEquipo.res.completada ? Math.round(sinEquipo.res.puntos) : 0), `${pb.datos?.puntos_totales}`);
  }
  check('total de partidas de historia abiertas ≤ 10', (await Promise.all(['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((x) => filas_runs(U[x])))).reduce((s, n) => s + n, 0) <= 10);
} catch (e) {
  if (e.message !== 'FIN_ANTICIPADO') check('ejecución sin excepción', false, e.stack?.split('\n').slice(0, 3).join(' | ') ?? e.message);
} finally {
  for (const id of ids) await borrar_usuario(id).catch(() => undefined);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* nada */ }
  try {
    if (ids.length) {
      const lista = ids.map((i) => `'${i}'`).join(',');
      const n = Number((await sql(`select count(*)::int as n from public.story_runs where user_id in (${lista})`))[0].n) + Number((await sql(`select count(*)::int as n from public.inventory where user_id in (${lista})`))[0].n);
      check('limpieza: sin filas residuales de los usuarios qa_pod_* (cascada)', n === 0, String(n));
    }
  } catch { /* nada */ }
}
const r = resumen();
void BYPASS;
process.exit(r.fallos.length ? 1 : 0);
