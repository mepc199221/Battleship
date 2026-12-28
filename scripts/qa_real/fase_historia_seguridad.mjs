// QA de seguridad del modo historia (tareas 4.1 y 4.2 de openspec/changes/modo-historia). Complementa fase_historia.mjs.
// SOLO contra el entorno QA (QA_BASE_URL + bypass de Vercel). La base de Supabase es COMPARTIDA con producción:
// usuarios desechables `qs_<x>_<3>` (<= 14 caracteres) creados y borrados aquí (try/finally); no se toca nada más.
// No imprime secretos. Volumen: unas 450 peticiones. Duración: ~2 min (una espera común de ~49 s por la regla del 80 %).
// Los FAIL son hallazgos reales (ver el informe); `info()` anota riesgo residual que no es un fallo binario.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ANON, BASE, BYPASS, SUPABASE_URL, SERVICE, borrar_usuario, check, clave_aleatoria, crear_usuario, dormir, resumen, sql } from './lib.mjs';

if (/battleship-online-roan\.vercel\.app|battleship-online\.vercel\.app/i.test(BASE) || !/-qa\./.test(BASE)) {
  console.error('Rechazado: QA_BASE_URL debe ser el entorno QA.');
  process.exit(2);
}

const env = Object.fromEntries(fs.readFileSync(new URL('../../.env', import.meta.url), 'utf8').split(/\r?\n/).filter((l) => /^[A-Za-z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const DOMINIO = env.AUTH_EMAIL_DOMAIN || 'jugadores.interno';
const JWT_SECRET = env.SUPABASE_JWT_SECRET;
const PAIS = 'Afghanistan'; // nivel 1 (60 s); uno de los 3 desbloqueados al empezar
const ids = [];
const infos = [];
const info = (t) => { infos.push(t); console.log(`INFO  ${t}`); };
const todas = []; // todas las respuestas (para el análisis de fugas)
const seeds = new Set();

// ---------- HTTP ----------
async function crudo(metodo, ruta, { token, cuerpo, headers = {}, origen } = {}) {
  const h = { ...headers };
  if (BYPASS) h['x-vercel-protection-bypass'] = BYPASS;
  if (token) h.authorization = `Bearer ${token}`;
  if (origen) h.origin = origen;
  const t0 = performance.now();
  try {
    const r = await fetch(BASE + ruta, { method: metodo, headers: h, body: cuerpo });
    const texto = await r.text();
    let datos = null;
    try { datos = JSON.parse(texto); } catch { /* texto plano */ }
    const res = { status: r.status, headers: r.headers, texto, datos, ms: performance.now() - t0, ruta };
    todas.push(res);
    return res;
  } catch (e) {
    return { status: 0, headers: new Headers(), texto: String(e.message), datos: null, ms: performance.now() - t0, ruta };
  }
}
const json = (metodo, ruta, token, obj, headers = {}) => crudo(metodo, ruta, { token, cuerpo: JSON.stringify(obj), headers: { 'content-type': 'application/json', ...headers } });
const raw = (ruta, token, texto, tipo = 'application/json') => crudo('POST', ruta, { token, cuerpo: texto, headers: { 'content-type': tipo } });
const sv = (ruta) => fetch(`${SUPABASE_URL}/rest/v1/${ruta}`, { headers: { apikey: SERVICE, authorization: `Bearer ${SERVICE}` } }).then((r) => r.json());
const rest = (token, metodo, ruta, cuerpo) =>
  fetch(`${SUPABASE_URL}/rest/v1/${ruta}`, { method: metodo, headers: { apikey: ANON, authorization: `Bearer ${token ?? ANON}`, 'content-type': 'application/json', prefer: 'return=representation' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined })
    .then(async (r) => ({ status: r.status, datos: await r.json().catch(() => null) }));
const mediana = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

// ---------- usuarios (sesión directa en Supabase Auth: no pasa por /api/auth/login ni su límite por IP) ----------
async function usuario(x) {
  const clave = clave_aleatoria();
  const u = `qs_${x}_${Math.random().toString(36).replace(/[^a-z]/g, '').padEnd(3, 'q').slice(0, 3)}`;
  if (u.length > 14) throw new Error('nombre largo');
  const c = await crear_usuario(u, clave);
  if (!c.id) throw new Error(`no se pudo crear ${x}: ${c.status} ${c.error}`);
  ids.push(c.id);
  const r = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'content-type': 'application/json' }, body: JSON.stringify({ email: `${u}@${DOMINIO}`, password: clave }) });
  const j = await r.json();
  if (!j.access_token) throw new Error(`sin sesión para ${x}`);
  return { id: c.id, token: j.access_token, nombre: u };
}
const inicio = async (u, country = PAIS) => {
  const r = await json('POST', '/api/historia/inicio', u.token, { country });
  if (r.status === 200) { u.run = r.datos.run_id; u.seed = r.datos.seed; u.t_inicio = Date.now(); seeds.add(String(r.datos.seed)); }
  return r;
};
const estado_run = async (id) => (await sv(`story_runs?id=eq.${id}&select=status,score`))[0];

// ---------- motor local (esbuild → módulo temporal): bot determinista ----------
const { build } = await import('esbuild');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qs_motor_'));
const motor_dir = new URL('../../src/engine/historia/', import.meta.url);
const entrada = path.join(tmp, 'entrada.ts');
fs.writeFileSync(entrada, `export * from ${JSON.stringify(fileURLToPath(new URL('index.ts', motor_dir)))};\nexport * from ${JSON.stringify(fileURLToPath(new URL('bot.ts', motor_dir)))};\n`);
await build({ entryPoints: [entrada], bundle: true, format: 'esm', platform: 'node', outfile: path.join(tmp, 'motor.mjs'), logLevel: 'error' });
const M = await import(pathToFileURL(path.join(tmp, 'motor.mjs')).href);
function bot(semilla, nivel, error = 0) {
  const sim = new M.Simulacion(semilla, nivel);
  while (!sim.terminada && sim.paso_n < 20000) { M.bot_jugar(sim, error); sim.paso(); }
  return { disparos: sim.registro_disparos, carriles: sim.registro_carriles, usos: sim.registro_usos, res: sim.resultado() };
}
const cuerpo_fin = (run_id, b) => ({ run_id, eventos: b.disparos, carril: b.carriles, ...(b.usos?.length ? { usos: b.usos } : {}) });

// ---------- JWT forjados (con el secreto del proyecto QA; solo para comprobar el rechazo) ----------
const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
const hs256 = (carga, secreto = JWT_SECRET, cab = { alg: 'HS256', typ: 'JWT' }) => {
  const h = b64(cab), c = b64(carga);
  return `${h}.${c}.${crypto.createHmac('sha256', secreto).update(`${h}.${c}`).digest('base64url')}`;
};

const ahora_s = () => Math.floor(Date.now() / 1000);
const UUID0 = '00000000-0000-4000-8000-000000000000';

try {
  console.log('Preparando usuarios desechables…');
  const U = {};
  for (const x of ['ana', 'beto', 'bot', 'replay', 'ritmo', 'orden', 'coord', 'tgrande', 'tneg', 'raro', 'vacio', 'r1', 'r2', 'r3', 'r4', 'ghost', 'uso1', 'uso2', 'uso3', 'uso4', 'uso5', 'uso6']) U[x] = await usuario(x);
  // r2/r3: cierres concurrentes (4.2). Todas las partidas «profundas» se abren ahora y comparten una única espera.
  const profundos = ['uso1', 'uso2', 'uso3', 'uso4', 'uso5', 'uso6', 'bot', 'replay', 'ritmo', 'orden', 'coord', 'tgrande', 'tneg', 'raro', 'vacio', 'r2', 'r3', 'ana', 'beto'];
  const ini = await Promise.all(profundos.map((x) => inicio(U[x])));
  check('setup: 19 partidas abiertas (inicio 200)', ini.every((r) => r.status === 200), ini.map((r) => r.status).join(','));
  const T0 = Date.now();

  // ═══ 1. Forma del cuerpo de `fin` (no debe tocar la partida ni dar 5xx) ═══
  console.log('\n### 1. Fuzzing de fin (forma) sobre la partida abierta de ana');
  const rid = U.ana.run;
  const ev = (n, paso = 400) => Array.from({ length: n }, (_, i) => ({ t: 1000 + i * paso, x: 0, y: 0 }));
  const casos400 = {
    'run_id ausente': { eventos: [] },
    'run_id null': { run_id: null, eventos: [] },
    'run_id numero': { run_id: 123, eventos: [] },
    'run_id array': { run_id: [rid], eventos: [] },
    'run_id objeto': { run_id: { $eq: rid }, eventos: [] },
    'run_id con salto de linea final': { run_id: `${rid}\n`, eventos: [] },
    'run_id SQLi 1': { run_id: "'; DROP TABLE story_runs;--", eventos: [] },
    'run_id SQLi 2 (OR 1=1)': { run_id: `${rid}' OR '1'='1`, eventos: [] },
    'run_id inyeccion filtro PostgREST': { run_id: 'eq.x,or(id.not.is.null)', eventos: [] },
    'run_id comodin': { run_id: '*', eventos: [] },
    'run_id uuid + sufijo': { run_id: `${rid}-ff`, eventos: [] },
    'run_id gigante': { run_id: 'a'.repeat(5000), eventos: [] },
    'eventos ausente': { run_id: rid },
    'eventos null': { run_id: rid, eventos: null },
    'eventos string': { run_id: rid, eventos: 'x' },
    'eventos numero': { run_id: rid, eventos: 5 },
    'eventos objeto con length': { run_id: rid, eventos: { length: 3 } },
    'eventos [null]': { run_id: rid, eventos: [null] },
    'eventos [[]]': { run_id: rid, eventos: [[]] },
    'eventos [string]': { run_id: rid, eventos: ['a'] },
    'evento t string': { run_id: rid, eventos: [{ t: '1000', x: 0, y: 0 }] },
    'evento t null': { run_id: rid, eventos: [{ t: null, x: 0, y: 0 }] },
    'evento t bool': { run_id: rid, eventos: [{ t: true, x: 0, y: 0 }] },
    'evento x array': { run_id: rid, eventos: [{ t: 1, x: [0], y: 0 }] },
    'evento y objeto': { run_id: rid, eventos: [{ t: 1, x: 0, y: {} }] },
    'evento sin y': { run_id: rid, eventos: [{ t: 1, x: 0 }] },
    'evento solo __proto__': { run_id: rid, eventos: [JSON.parse('{"__proto__":{"t":1,"x":0,"y":0}}')] },
    'carril no array': { run_id: rid, eventos: [], carril: 'x' },
    'carril c=2': { run_id: rid, eventos: [], carril: [{ t: 1, c: 2 }] },
    'carril c string': { run_id: rid, eventos: [], carril: [{ t: 1, c: '1' }] },
    'carril c 0.5': { run_id: rid, eventos: [], carril: [{ t: 1, c: 0.5 }] },
    'carril c null': { run_id: rid, eventos: [], carril: [{ t: 1, c: null }] },
    'carril t null': { run_id: rid, eventos: [], carril: [{ t: null, c: 1 }] },
    '601 eventos': { run_id: rid, eventos: ev(601, 10) },
    '3000 eventos (cuerpo > 64 KB)': { run_id: rid, eventos: ev(3000, 1) },
    // Radio (usos): forma inválida → 400
    'usos no array (string)': { run_id: rid, eventos: [], usos: 'x' },
    'usos objeto': { run_id: rid, eventos: [], usos: { t: 1 } },
    'usos [null]': { run_id: rid, eventos: [], usos: [null] },
    'usos [numero]': { run_id: rid, eventos: [], usos: [5] },
    'uso t string': { run_id: rid, eventos: [], usos: [{ t: '5000' }] },
    'uso t null': { run_id: rid, eventos: [], usos: [{ t: null }] },
    'uso sin t': { run_id: rid, eventos: [], usos: [{}] },
    // 'usos demasiados' ya no es un error de forma: la capacidad de la bodega depende del equipo, la decide el motor (422 invalid_run, solo invalida la partida propia).
    'usos 601': { run_id: rid, eventos: [], usos: Array.from({ length: 601 }, (_, i) => ({ t: 1000 + i * 2000 })) },
    '601 carriles': { run_id: rid, eventos: [], carril: Array.from({ length: 601 }, (_, i) => ({ t: i + 1, c: 1 })) },
  };
  for (const [n, c] of Object.entries(casos400)) {
    const r = await json('POST', '/api/historia/fin', U.ana.token, c);
    check(`fin fuzz [${n}] → 400 sin 5xx`, r.status === 400, `${r.status} ${r.texto.slice(0, 100)}`);
  }
  // Cuerpos en bruto (JSON inválido, valores no representables, claves duplicadas, tipos de contenido).
  const brutos = {
    'JSON truncado': [`{"run_id":"${rid}","eventos":[`, 'application/json'],
    'JSON con NaN': [`{"run_id":"${rid}","eventos":[{"t":NaN,"x":0,"y":0}]}`, 'application/json'],
    'JSON con Infinity': [`{"run_id":"${rid}","eventos":[{"t":Infinity,"x":0,"y":0}]}`, 'application/json'],
    't = 1e999 (→ Infinity al parsear)': [`{"run_id":"${rid}","eventos":[{"t":1e999,"x":0,"y":0}]}`, 'application/json'],
    'x = -1e999': [`{"run_id":"${rid}","eventos":[{"t":1,"x":-1e999,"y":0}]}`, 'application/json'],
    'basura binaria': ['\u0000\u0001\u0002{{{', 'application/json'],
    'cuerpo vacio': ['', 'application/json'],
    'null': ['null', 'application/json'],
    'array raiz': [`[{"run_id":"${rid}"}]`, 'application/json'],
    'string raiz': ['"hola"', 'application/json'],
    'numero raiz': ['123', 'application/json'],
    'texto plano con JSON': [`{"run_id":"${rid}","eventos":[]}`, 'text/plain'],
    'form-urlencoded': [`run_id=${rid}&eventos=[]`, 'application/x-www-form-urlencoded'],
    'claves duplicadas (la ultima gana: run_id basura)': [`{"run_id":"${rid}","run_id":"x","eventos":[]}`, 'application/json'],
    '__proto__ y constructor como claves': [`{"run_id":"x","__proto__":{"run_id":"${rid}","eventos":[]},"constructor":{"prototype":{"run_id":"${rid}"}}}`, 'application/json'],
    'anidado 5000 niveles en eventos': [`{"run_id":"${rid}","eventos":${'['.repeat(5000)}${']'.repeat(5000)}}`, 'application/json'],
    'anidado 200000 niveles en eventos (~400 KB)': [`{"run_id":"${rid}","eventos":${'['.repeat(200000)}${']'.repeat(200000)}}`, 'application/json'],
    'objetos anidados 5000 niveles': [`{"run_id":"${rid}","eventos":[${'{"a":'.repeat(5000)}1${'}'.repeat(5000)}]}`, 'application/json'],
    'cuerpo de 500 KB': [`{"run_id":"${rid}","eventos":[],"relleno":"${'A'.repeat(500_000)}"}`, 'application/json'],
  };
  for (const [n, [texto, tipo]] of Object.entries(brutos)) {
    const r = await raw('/api/historia/fin', U.ana.token, texto, tipo);
    const ok = r.status >= 400 && r.status < 500;
    check(`fin bruto [${n}] → 4xx (nunca 5xx)`, ok, `${r.status} ${r.texto.slice(0, 120)}`);
  }
  { // 5 MB: supera el límite de la plataforma (4,5 MB)
    const r = await raw('/api/historia/fin', U.ana.token, `{"run_id":"${rid}","relleno":"${'A'.repeat(5 * 1024 * 1024)}"}`);
    check('fin con cuerpo de 5 MB → 413/4xx (no 5xx)', r.status >= 400 && r.status < 500, `${r.status} ${r.texto.slice(0, 100)}`);
  }
  {
    const est = await estado_run(rid);
    check('tras todo el fuzzing de forma la partida de ana sigue en_curso (400 no la toca)', est?.status === 'en_curso', JSON.stringify(est));
  }

  console.log('\n### 1b. Fuzzing de inicio');
  const paises = { 'country numero': 5, 'country array': ['Fiji'], 'country objeto': { $ne: null }, 'country null': null, 'country vacio': '', 'country 81 chars': 'A'.repeat(81), 'country minusculas': 'fiji', 'country con espacios': ' Fiji ', 'country __proto__': '__proto__', 'country constructor': 'constructor', 'country toString': 'toString', 'country SQLi': "Fiji'; DROP TABLE story_runs;--", 'country unicode homoglifo': 'Fіji', 'country con NUL': 'Fiji\u0000' };
  for (const [n, c] of Object.entries(paises)) {
    const r = await json('POST', '/api/historia/inicio', U.beto.token, { country: c });
    check(`inicio [${n}] → 400`, r.status === 400, `${r.status} ${r.texto.slice(0, 100)}`);
  }
  for (const [n, t] of Object.entries({ 'JSON invalido': '{"country":', 'cuerpo vacio': '', 'null': 'null', 'array': '[]' })) {
    const r = await raw('/api/historia/inicio', U.beto.token, t);
    check(`inicio bruto [${n}] → 4xx (no 5xx)`, r.status >= 400 && r.status < 500, `${r.status} ${r.texto.slice(0, 100)}`);
  }
  check('inicio con country repetido y campos extra no cambia nivel ni semilla elegidos por el servidor', await (async () => {
    const r = await raw('/api/historia/inicio', U.beto.token, '{"country":"Afghanistan","level":3,"seed":1,"user_id":"' + U.ana.id + '"}');
    if (r.status !== 200) return false;
    seeds.add(String(r.datos.seed)); U.beto.run = r.datos.run_id;
    const f = (await sv(`story_runs?id=eq.${r.datos.run_id}&select=user_id,level,seed`))[0];
    return r.datos.level === 1 && r.datos.seed !== 1 && f.user_id === U.beto.id && f.level === 1 && f.seed === r.datos.seed;
  })());

  // ═══ 2. Tokens ═══
  console.log('\n### 2. Tokens (en progreso, GET)');
  const ahora = ahora_s();
  const carga_ok = { sub: U.ana.id, role: 'authenticated', aud: 'authenticated', iat: ahora, exp: ahora + 600 };
  const real = U.ana.token.split('.');
  const rechazos = {
    'sin cabecera': undefined,
    'Bearer vacio': '',
    'solo la palabra Bearer': 'Bearer',
    'esquema Basic': `Basic ${Buffer.from('a:b').toString('base64')}`,
    'dos tokens': `Bearer ${U.ana.token} ${U.ana.token}`,
    'token sin firma': `Bearer ${real[0]}.${real[1]}.`,
    'payload alterado (sub de beto) con firma de ana': `Bearer ${real[0]}.${b64({ ...JSON.parse(Buffer.from(real[1], 'base64url')), sub: U.beto.id })}.${real[2]}`,
    'alg none': `Bearer ${b64({ alg: 'none', typ: 'JWT' })}.${b64(carga_ok)}.`,
    'HS512 (algoritmo no admitido)': `Bearer ${hs256(carga_ok, JWT_SECRET, { alg: 'HS512', typ: 'JWT' })}`,
    'HS256 con firma de un secreto inventado': `Bearer ${hs256(carga_ok, 'inventado')}`,
    'HS256 firmado con la anon key como secreto': `Bearer ${hs256(carga_ok, ANON)}`,
    'ES256 con kid desconocido': `Bearer ${b64({ alg: 'ES256', typ: 'JWT', kid: 'no-existe' })}.${b64(carga_ok)}.${crypto.randomBytes(64).toString('base64url')}`,
    'ES256 sin kid': `Bearer ${b64({ alg: 'ES256', typ: 'JWT' })}.${b64(carga_ok)}.${crypto.randomBytes(64).toString('base64url')}`,
    'CADUCADO (HS256 bien firmado, exp en el pasado)': `Bearer ${hs256({ ...carga_ok, exp: ahora - 30 })}`,
    'nbf en el futuro': `Bearer ${hs256({ ...carga_ok, nbf: ahora + 3600 })}`,
    'sin exp': `Bearer ${hs256({ sub: carga_ok.sub, role: 'authenticated' })}`,
    'exp como string': `Bearer ${hs256({ ...carga_ok, exp: String(ahora + 600) })}`,
    'rol anon bien firmado (otro tipo de token)': `Bearer ${hs256({ ...carga_ok, role: 'anon' })}`,
    'rol service_role forjado': `Bearer ${hs256({ ...carga_ok, role: 'service_role' })}`,
    'sin sub': `Bearer ${hs256({ role: 'authenticated', exp: ahora + 600 })}`,
    'la anon key como token': `Bearer ${ANON}`,
    'basura': 'Bearer no-es-un-token',
    'token con 20 KB': `Bearer ${'a'.repeat(20000)}.${'b'.repeat(10)}.${'c'.repeat(10)}`,
  };
  for (const [n, cab] of Object.entries(rechazos)) {
    const r = await crudo('GET', '/api/historia/progreso', { headers: cab === undefined ? {} : { authorization: cab } });
    // Los tokens con firma vacía (`a.b.`) los corta el borde de Vercel con 403 antes de llegar a la función: también es un rechazo.
    check(`token [${n}] → 401 (o 403 del borde de Vercel) y sin datos`, (r.status === 401 || (r.status === 403 && /^Forbidden/.test(r.texto))) && !r.datos?.paises, `${r.status} ${r.texto.slice(0, 100)}`);
  }
  { // El mismo rechazo en las rutas que escriben (token caducado en inicio y fin).
    const cad = hs256({ ...carga_ok, exp: ahora - 30 });
    const a = await json('POST', '/api/historia/inicio', cad, { country: PAIS });
    const b = await json('POST', '/api/historia/fin', cad, { run_id: rid, eventos: [] });
    check('token caducado: inicio y fin → 401', a.status === 401 && b.status === 401, `${a.status} ${b.status}`);
    check('token caducado: mensaje distinguible para el cliente (code invalid_token)', a.datos?.error?.code === 'invalid_token', JSON.stringify(a.datos));
  }
  { // Usuario borrado con token aún vigente (la sesión dura ~1 h): nunca debe ser 5xx.
    await borrar_usuario(U.ghost.id);
    const p = await crudo('GET', '/api/historia/progreso', { token: U.ghost.token });
    const i = await json('POST', '/api/historia/inicio', U.ghost.token, { country: PAIS });
    const f = await json('POST', '/api/historia/fin', U.ghost.token, { run_id: rid, eventos: [] });
    check('token de usuario BORRADO: progreso sin 5xx', p.status < 500, `${p.status} ${p.texto.slice(0, 100)}`);
    check('[BAJA] token de usuario BORRADO: inicio sin 5xx (el FK a auth.users rompe el INSERT)', i.status < 500, `${i.status} ${i.texto.slice(0, 100)}`);
    check('token de usuario borrado: fin ajeno → 404 sin 5xx', f.status === 404, `${f.status}`);
  }

  // ═══ 3. Métodos HTTP, rutas y CORS ═══
  console.log('\n### 3. Métodos, rutas y CORS');
  for (const accion of ['inicio', 'fin', 'progreso']) {
    const permitido = accion === 'progreso' ? 'GET' : 'POST';
    for (const m of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD']) {
      if (m === permitido) continue;
      const r = await crudo(m, `/api/historia/${accion}`, { token: U.ana.token, origen: 'https://evil.example', cuerpo: ['GET', 'HEAD', 'OPTIONS'].includes(m) ? undefined : '{}', headers: { 'content-type': 'application/json' } });
      const acao = r.headers.get('access-control-allow-origin');
      check(`${m} ${accion} → no 5xx, sin ejecutar nada, sin CORS abierto`, r.status < 500 && r.status !== 200 && (!acao || (acao !== '*' && !/evil/.test(acao))) && !r.headers.get('access-control-allow-credentials'), `${r.status} acao=${acao}`);
    }
  }
  {
    const pre = await crudo('OPTIONS', '/api/historia/fin', { origen: 'https://evil.example', headers: { 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization,content-type' } });
    const acao = pre.headers.get('access-control-allow-origin');
    check('preflight desde un origen ajeno no recibe Access-Control-Allow-Origin', !acao || (acao !== '*' && !/evil/.test(acao)), `${pre.status} acao=${acao}`);
    const ok = await crudo('GET', '/api/historia/progreso', { token: U.ana.token, origen: 'https://evil.example' });
    check('respuesta real con Origin ajeno: sin ACAO (el navegador ajeno no puede leerla)', !ok.headers.get('access-control-allow-origin'), String(ok.headers.get('access-control-allow-origin')));
    check('API con Cache-Control: no-store', /no-store/.test(ok.headers.get('cache-control') ?? ''), String(ok.headers.get('cache-control')));
    check('API sin cabecera x-powered-by (no revela el stack)', !ok.headers.get('x-powered-by'), String(ok.headers.get('x-powered-by')));
  }
  for (const accion of ['nada', '__proto__', 'constructor', 'toString', 'hasOwnProperty', 'INICIO', 'inicio%00', '..%2fauth%2flogin', 'inicio/extra']) {
    const r = await crudo('GET', `/api/historia/${accion}`, { token: U.ana.token });
    check(`ruta /api/historia/${accion} → 404/405 sin 5xx ni ejecutar nada`, (r.status === 404 || r.status === 405 || r.status === 400) && !r.datos?.paises, `${r.status} ${r.texto.slice(0, 80)}`);
  }

  // ═══ 4. Enumeración de partidas ajenas ═══
  console.log('\n### 4. Enumeración: partida ajena vs inexistente');
  {
    const cheat = { run_id: U.ana.run, eventos: [{ t: 5, x: 99, y: 99 }, { t: 1, x: 0, y: 0 }] }; // sería 422 si fuese propia
    const a = await json('POST', '/api/historia/fin', U.beto.token, cheat);
    const b = await json('POST', '/api/historia/fin', U.beto.token, { ...cheat, run_id: UUID0 });
    check('fin con trampas sobre partida AJENA → 404 (no 422): no revela que exista', a.status === 404 && b.status === 404, `${a.status} ${b.status}`);
    check('cuerpo de error idéntico entre ajena e inexistente', a.texto === b.texto, `${a.texto} | ${b.texto}`);
    const est = await estado_run(U.ana.run);
    check('el intento ajeno NO invalida la partida de la víctima', est?.status === 'en_curso', JSON.stringify(est));
    // tiempos: 20 muestras alternadas
    const ta = [], tb = [];
    for (let i = 0; i < 20; i++) {
      ta.push((await json('POST', '/api/historia/fin', U.beto.token, { run_id: U.ana.run, eventos: [] })).ms);
      tb.push((await json('POST', '/api/historia/fin', U.beto.token, { run_id: crypto.randomUUID(), eventos: [] })).ms);
    }
    const [ma, mb] = [mediana(ta), mediana(tb)];
    check(`tiempos indistinguibles ajena vs inexistente (medianas ${ma.toFixed(0)} / ${mb.toFixed(0)} ms)`, Math.abs(ma - mb) < Math.max(40, 0.25 * Math.min(ma, mb)), `${ma} ${mb}`);
  }

  // ═══ 5. RLS y RPC directos (complementa fase_historia.mjs) ═══
  console.log('\n### 5. PostgREST: RLS y RPC');
  {
    const x = await rest(U.beto.token, 'GET', `story_runs?user_id=eq.${U.ana.id}&select=id,seed`);
    check('beto no lista partidas de ana filtrando por user_id (seed incluida)', x.status === 200 && x.datos.length === 0, JSON.stringify(x.datos).slice(0, 100));
    const o = await rest(U.beto.token, 'GET', `story_runs?or=(user_id.eq.${U.ana.id},user_id.eq.${U.beto.id})&select=id,seed,user_id`);
    check('beto con or=() solo ve las suyas', o.status === 200 && o.datos.every((f) => f.user_id === U.beto.id), JSON.stringify(o.datos).slice(0, 100));
    const p = await rest(U.beto.token, 'GET', `story_progress?select=*`);
    check('beto no ve story_progress de otros', p.status === 200 && p.datos.length === 0);
    const up = await rest(U.beto.token, 'POST', 'story_progress?on_conflict=user_id,country', { user_id: U.beto.id, country: 'Fiji', best_score: 9999, best_time_ms: 1, stars: 3 });
    check('upsert de story_progress denegado', up.status === 401 || up.status === 403, `${up.status}`);
    const pa = await rest(U.beto.token, 'PATCH', `story_runs?id=eq.${U.beto.run}`, { status: 'completada', score: 9999, stars: 3 });
    check('PATCH de la propia partida denegado', pa.status === 401 || pa.status === 403, `${pa.status}`);
    const rp = { p_run: U.beto.run, p_user: U.beto.id, p_status: 'completada', p_score: 9999, p_hull: 5, p_shots: 1, p_hits: 1, p_duration_ms: 1, p_stars: 3 };
    for (const [n, tok] of [['authenticated', U.beto.token], ['anon', undefined]]) {
      const r = await rest(tok, 'POST', 'rpc/historia_registrar_fin', rp);
      check(`RPC historia_registrar_fin como ${n} denegado (no 200)`, r.status === 401 || r.status === 403 || r.status === 404, `${r.status} ${JSON.stringify(r.datos).slice(0, 100)}`);
    }
    const est = await estado_run(U.beto.run);
    check('la partida de beto sigue en_curso tras los intentos directos', est?.status === 'en_curso', JSON.stringify(est));
    const rpc_ana = await rest(U.beto.token, 'POST', 'rpc/historia_registrar_fin', { ...rp, p_run: U.ana.run, p_user: U.ana.id, p_status: 'invalida' });
    check('RPC para cerrar la partida de OTRO usuario denegada', rpc_ana.status !== 200, `${rpc_ana.status}`);
    const sem = await rest(U.beto.token, 'GET', `story_runs?id=eq.${U.beto.run}&select=seed`);
    info(`el dueño puede leer la semilla de sus propias partidas por PostgREST (status ${sem.status}); por diseño: ya la recibe en inicio`);
  }

  // ═══ 6. SQL: grants, RLS, función ═══
  console.log('\n### 6. SQL: migración 0010 (privilegios, RLS, search_path)');
  try {
    const firma = 'public.historia_registrar_fin(uuid,uuid,text,int,int,int,int,int,int)';
    const [f] = await sql(`select has_function_privilege('anon','${firma}','execute') anon, has_function_privilege('authenticated','${firma}','execute') authenticated, has_function_privilege('service_role','${firma}','execute') service_role, (select prosecdef from pg_proc where oid='${firma}'::regprocedure) secdef, (select proconfig from pg_proc where oid='${firma}'::regprocedure) cfg, (select proacl::text from pg_proc where oid='${firma}'::regprocedure) acl, (select pg_get_userbyid(proowner) from pg_proc where oid='${firma}'::regprocedure) owner`);
    check('historia_registrar_fin NO ejecutable por anon', f.anon === false, JSON.stringify(f));
    check('historia_registrar_fin NO ejecutable por authenticated', f.authenticated === false, JSON.stringify(f));
    check('historia_registrar_fin ejecutable por service_role', f.service_role === true, JSON.stringify(f));
    check('ACL de la función sin PUBLIC (proacl no contiene "=X/")', !/(^|[{,])=X\//.test(f.acl ?? ''), String(f.acl));
    check('función SECURITY DEFINER con search_path fijado a vacío', f.secdef === true && (f.cfg ?? []).some((c) => /^search_path=("")?$/.test(c)), JSON.stringify({ secdef: f.secdef, cfg: f.cfg }));
    const [d] = await sql(`select pg_get_functiondef('${firma}'::regprocedure) def`);
    const cuerpo = d.def.split('$$')[1] ?? d.def;
    const sin_calificar = [...cuerpo.matchAll(/(?<!do\s+)\b(from|into|update|join)\s+(?!public\.)([a-z_]+)\b/gi)].filter((m) => !/^(r|pr|sp|found)$/i.test(m[2]) && !/^(into)$/i.test(m[1]));
    check('cuerpo de la función: todas las tablas calificadas (public.*), sin objetos resolubles por search_path', sin_calificar.length === 0, JSON.stringify(sin_calificar.map((m) => m[0])));
    const tablas = await sql(`select c.relname, c.relrowsecurity rls, c.relforcerowsecurity forzado, has_table_privilege('anon',c.oid,'select,insert,update,delete,truncate,references,trigger') anon_algo, has_table_privilege('authenticated',c.oid,'insert') a_ins, has_table_privilege('authenticated',c.oid,'update') a_upd, has_table_privilege('authenticated',c.oid,'delete') a_del, has_table_privilege('authenticated',c.oid,'truncate') a_trunc, has_table_privilege('authenticated',c.oid,'select') a_sel from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('story_runs','story_progress')`);
    check('story_runs y story_progress: RLS activado', tablas.length === 2 && tablas.every((t) => t.rls), JSON.stringify(tablas));
    check('anon sin NINGÚN privilegio sobre las tablas (ni select/insert/…/trigger)', tablas.every((t) => !t.anon_algo), JSON.stringify(tablas));
    check('authenticated: solo SELECT (sin insert/update/delete/truncate)', tablas.every((t) => t.a_sel && !t.a_ins && !t.a_upd && !t.a_del && !t.a_trunc), JSON.stringify(tablas));
    const col = await sql(`select table_name, grantee, privilege_type from information_schema.column_privileges where table_schema='public' and table_name in ('story_runs','story_progress') and grantee in ('anon','authenticated','PUBLIC') and privilege_type<>'SELECT'`);
    check('sin privilegios de escritura por columna para anon/authenticated/PUBLIC', col.length === 0, JSON.stringify(col));
    const pol = await sql(`select tablename, policyname, cmd, roles::text, qual from pg_policies where schemaname='public' and tablename in ('story_runs','story_progress')`);
    check('solo hay políticas SELECT para authenticated con (select auth.uid()) = user_id', pol.length === 2 && pol.every((p) => p.cmd === 'SELECT' && /authenticated/.test(p.roles) && /auth\.uid\(\)/.test(p.qual) && /user_id/.test(p.qual)), JSON.stringify(pol));
    const fks = await sql(`select conrelid::regclass::text tabla, a.attname col, (select count(*) from pg_index i where i.indrelid=c.conrelid and i.indkey[0]=c.conkey[1]) indices from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1] where c.contype='f' and c.conrelid in ('public.story_runs'::regclass,'public.story_progress'::regclass)`);
    check('claves foráneas con índice (aviso unindexed_foreign_keys del asesor)', fks.every((k) => Number(k.indices) >= 1), JSON.stringify(fks));
    const otras = await sql(`select p.proname, has_function_privilege('anon',p.oid,'execute') anon_exec, has_function_privilege('authenticated',p.oid,'execute') auth_exec from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosecdef and p.proname like 'historia%'`);
    check('ninguna SECURITY DEFINER de historia expuesta a anon/authenticated (avisos 0028/0029 del asesor)', otras.every((o) => !o.anon_exec && !o.auth_exec), JSON.stringify(otras));
    const ind = await sql(`select indexdef from pg_indexes where schemaname='public' and indexname='story_runs_en_curso_uidx'`);
    check('existe el índice único parcial de una sola partida en_curso por usuario', ind.length === 1 && /unique/i.test(ind[0].indexdef) && /en_curso/.test(ind[0].indexdef), JSON.stringify(ind));
    try {
      const REF = env.SUPABASE_PROJECT_REF_QA;
      const r = await fetch(`https://api.supabase.com/v1/projects/${REF}/advisors/security`, { headers: { Authorization: `Bearer ${env.SUPABASE_ACCESS_TOKEN}` } });
      if (r.ok) {
        const j = await r.json();
        // INFO rls_enabled_no_policy = tablas con RLS y sin políticas a propósito (solo service_role); se vigilan avisos WARN/ERROR.
        const l = (j.lints ?? j ?? []).filter?.((x) => /story_|historia/i.test(JSON.stringify(x)) && !(x.level === 'INFO' && x.name === 'rls_enabled_no_policy')) ?? [];
        check('asesor de seguridad de Supabase: 0 avisos sobre story_*/historia_*', l.length === 0, JSON.stringify(l).slice(0, 300));
      } else info(`asesor de seguridad por API no disponible (HTTP ${r.status}); se sustituyó por las consultas SQL equivalentes de arriba`);
    } catch { info('asesor de seguridad por API no disponible; se sustituyó por consultas SQL equivalentes'); }
  } catch (e) {
    check('verificación SQL (API de gestión)', false, e.message);
  }

  // ═══ 7. Carrera en inicio (4.2) y ritmo bajo concurrencia ═══
  console.log('\n### 7. Concurrencia en inicio');
  {
    const rs = await Promise.all(Array.from({ length: 20 }, () => json('POST', '/api/historia/inicio', U.r1.token, { country: PAIS })));
    const cuenta = rs.reduce((a, r) => ((a[r.status] = (a[r.status] ?? 0) + 1), a), {});
    for (const r of rs) if (r.status === 200) seeds.add(String(r.datos.seed));
    info(`20 inicio simultáneos (mismo usuario): ${JSON.stringify(cuenta)}`);
    check('[tarea 6.1] 20 inicio simultáneos: ninguna respuesta 5xx (solo 200/409/429)', rs.every((r) => [200, 409, 429].includes(r.status)), JSON.stringify(cuenta));
    check('20 inicio simultáneos: al menos uno 200', (cuenta[200] ?? 0) >= 1, JSON.stringify(cuenta));
    const filas = await sv(`story_runs?user_id=eq.${U.r1.id}&select=id,status,seed`);
    const en_curso = filas.filter((f) => f.status === 'en_curso').length;
    check('como mucho UNA partida en_curso tras 20 inicio simultáneos', en_curso <= 1, `en_curso=${en_curso} filas=${filas.length}`);
    const sem = rs.filter((r) => r.status === 200).map((r) => r.datos.seed);
    check('semillas distintas entre los inicios concurrentes', new Set(sem).size === sem.length, `${sem.length} vs ${new Set(sem).size}`);
    check('las respuestas 200 devuelven semilla entera en [1, 2^31-2] y nivel 1', rs.filter((r) => r.status === 200).every((r) => Number.isInteger(r.datos.seed) && r.datos.seed >= 1 && r.datos.seed <= 2 ** 31 - 2 && r.datos.level === 1));
  }
  {
    // Ritmo: 35 inicio simultáneos de un usuario nuevo; el límite es 30/h. Si pasan más de 30 hay evasión por concurrencia.
    const rs = await Promise.all(Array.from({ length: 35 }, () => json('POST', '/api/historia/inicio', U.r4.token, { country: PAIS })));
    const cuenta = rs.reduce((a, r) => ((a[r.status] = (a[r.status] ?? 0) + 1), a), {});
    for (const r of rs) if (r.status === 200) seeds.add(String(r.datos.seed));
    const filas = await sv(`story_runs?user_id=eq.${U.r4.id}&select=id,status`);
    info(`35 inicio simultáneos (límite 30/h): ${JSON.stringify(cuenta)}; filas creadas=${filas.length}`);
    check('[BAJA] el límite de 30 inicios/h no se evade con ráfagas concurrentes (filas creadas <= 30)', filas.length <= 30, `filas=${filas.length}`);
    check('[tarea 6.1] ráfaga de 35: sin 5xx', rs.every((r) => r.status < 500), JSON.stringify(cuenta));
    check('ráfaga de 35: como mucho una en_curso', filas.filter((f) => f.status === 'en_curso').length <= 1);
  }

  // ═══ 8. Espera común: regla del 80 % (48 s en nivel 1) ═══
  const falta = 49_500 - (Date.now() - T0);
  if (falta > 0) {
    console.log(`\n(esperando ${Math.ceil(falta / 1000)} s para superar el 80 % de la ruta en las partidas abiertas)`);
    await dormir(falta);
  }

  // ═══ 9. Trampas con la duración ya legítima (aquí sí se alcanzan las reglas de fondo, no la de duración) ═══
  console.log('\n### 9. Trampas tras la espera (el rechazo ya no puede deberse a la duración)');
  const fin = (u, c) => json('POST', '/api/historia/fin', u.token, c);
  const caso = async (n, u, eventos, carril, esperado) => {
    const r = await fin(u, { run_id: u.run, eventos, ...(carril ? { carril } : {}) });
    const est = await estado_run(u.run);
    check(`${n}: ${esperado}`, r.status === esperado && (esperado !== 422 || est?.status === 'invalida'), `${r.status} ${r.texto.slice(0, 100)} run=${JSON.stringify(est)}`);
    return r;
  };
  await caso('cadencia 10/s (20 disparos en 2 s)', U.ritmo, Array.from({ length: 20 }, (_, i) => ({ t: 5000 + i * 100, x: 0, y: 0 })), null, 422);
  await caso('tiempos no crecientes', U.orden, [{ t: 2000, x: 0, y: 0 }, { t: 1000, x: 0, y: 0 }], null, 422);
  await caso('coordenada x=5 fuera de [-1,1]', U.coord, [{ t: 2000, x: 5, y: 0 }], null, 422);
  await caso('t = 1e308 (finito, enorme)', U.tgrande, [{ t: 1e308, x: 0, y: 0 }], null, 422);
  await caso('carril con t negativo', U.tneg, [], [{ t: -5, c: 1 }], 422);
  const raro = await fin(U.raro, { run_id: U.raro.run, eventos: [{ t: 0, x: -0, y: 1 }, { t: 1000.5, x: 1, y: -1 }, { t: 2000.25, x: 0.123456789012345678, y: 0 }], carril: [{ t: 500, c: 1 }, { t: 600, c: 1 }, { t: 700, c: 1 }] });
  check('eventos exóticos pero válidos (t fraccionario, -0, bordes, carril repetido) → 200 sin 5xx', raro.status === 200 && ['derrota', 'invalida', 'completada'].includes(raro.datos?.status), `${raro.status} ${raro.texto.slice(0, 120)}`);
  const vacio = await fin(U.vacio, { run_id: U.vacio.run, eventos: [] });
  check('sin disparos ni carriles (carril omitido): 200 y NO conquista', vacio.status === 200 && vacio.datos.conquistado === false, `${vacio.status} ${vacio.texto.slice(0, 120)}`);

  console.log('\n### 9a. Usos del Radio (nivel 1 no tiene cajas: cualquier uso es imposible)');
  const caso_uso = async (n, u, usos, esperado) => {
    const r = await fin(u, { run_id: u.run, eventos: [], usos });
    const est = await estado_run(u.run);
    check(`usos ${n}: ${esperado}`, r.status === esperado && (esperado !== 422 || est?.status === 'invalida'), `${r.status} ${r.texto.slice(0, 100)} run=${JSON.stringify(est)}`);
  };
  await caso_uso('uso imposible (sin bodega)', U.uso1, [{ t: 9000 }], 422);
  await caso_uso('tiempos no crecientes', U.uso2, [{ t: 9000 }, { t: 8000 }], 422);
  await caso_uso('tiempos repetidos', U.uso3, [{ t: 9000 }, { t: 9000 }], 422);
  await caso_uso('t negativo', U.uso4, [{ t: -1 }], 422);
  await caso_uso('t = 1e308 (fuera de la ruta)', U.uso5, [{ t: 1e308 }], 422);
  { // compatibilidad: sin `usos` (cliente anterior) y `usos: []` siguen valiendo
    const r = await fin(U.uso6, { run_id: U.uso6.run, eventos: [], usos: [] });
    check('usos [] (o ausente) → 200 sin 5xx', r.status === 200, `${r.status} ${r.texto.slice(0, 100)}`);
  }

  console.log('\n### 9b. Jugador perfecto (bot) y reproducción');
  const b1 = bot(U.bot.seed, 1);
  const rb = await fin(U.bot, cuerpo_fin(U.bot.run, b1));
  const t_real = (Date.now() - U.bot.t_inicio) / 1000;
  info(`bot (error 0) en nivel 1: local → ${b1.res.completada ? 'completada' : 'no'}, ${b1.res.estrellas}★, ${b1.res.puntos} pts, ${b1.res.disparos} disparos, ${b1.res.aciertos} aciertos; enviado tras ${t_real.toFixed(0)} s reales; servidor → ${rb.status} ${JSON.stringify(rb.datos).slice(0, 200)}`);
  check('el servidor reproduce EXACTAMENTE el resultado local del motor (determinismo cliente/servidor, mismo score y estrellas)', rb.status === 200 && rb.datos.score === Math.round(b1.res.puntos) && rb.datos.stars === b1.res.estrellas, `${rb.status} ${JSON.stringify(rb.datos).slice(0, 150)} local=${b1.res.puntos}/${b1.res.estrellas}`);
  const prog = await json('GET', '/api/historia/progreso', U.bot.token);
  check('RIESGO RESIDUAL: un bot que dispara con precisión perfecta CONQUISTA el país y el servidor no lo distingue de un humano', rb.datos?.conquistado === true && prog.datos?.paises?.length === 1, JSON.stringify(rb.datos).slice(0, 120));
  const cierre2 = await fin(U.bot, cuerpo_fin(U.bot.run, b1));
  check('reenviar la misma partida ya cerrada → 409 run_closed', cierre2.status === 409 && cierre2.datos?.error?.code === 'run_closed', `${cierre2.status}`);
  const prog2 = await json('GET', '/api/historia/progreso', U.bot.token);
  check('el reenvío no duplica la conquista (runs=1 en story_progress)', ((await sv(`story_progress?user_id=eq.${U.bot.id}&select=runs`))[0]?.runs) === 1 && prog2.datos.paises.length === 1);

  // Reproducción de una partida válida ajena con OTRO run_id (otra semilla).
  const rr = await fin(U.replay, cuerpo_fin(U.replay.run, b1));
  const progr = await json('GET', '/api/historia/progreso', U.replay.token);
  info(`replay de los eventos del bot (semilla ${'«otra»'}) contra una partida distinta: ${rr.status} ${JSON.stringify(rr.datos).slice(0, 160)}`);
  check('replay de eventos ajenos con otro run_id: 200/422 sin 5xx', [200, 422].includes(rr.status), `${rr.status}`);
  check('replay de eventos ajenos NO reproduce el resultado original (se recalcula con SU semilla: otra puntuación o no conquista)', !(rr.datos?.conquistado === true && rr.datos?.score === rb.datos?.score), JSON.stringify(rr.datos).slice(0, 120));
  if (rr.datos?.conquistado) info('el replay ajeno concretó una conquista con otra semilla (el jefe sigue una trayectoria independiente de la semilla); no es evasión de la semilla, solo coincidencia de eventos');
  void progr;

  // ═══ 10. Cierres concurrentes de la misma partida (4.2) ═══
  console.log('\n### 10. Concurrencia en fin');
  {
    const b = bot(U.r2.seed, 1);
    const rs = await Promise.all(Array.from({ length: 5 }, () => fin(U.r2, cuerpo_fin(U.r2.run, b))));
    const cuenta = rs.reduce((a, r) => ((a[r.status] = (a[r.status] ?? 0) + 1), a), {});
    info(`5 fin simultáneos (misma partida, mismo payload válido): ${JSON.stringify(cuenta)}`);
    check('5 fin simultáneos: exactamente UN 200, resto 409 run_closed, ningún 5xx', cuenta[200] === 1 && cuenta[409] === 4 && rs.filter((r) => r.status === 409).every((r) => r.datos?.error?.code === 'run_closed'), JSON.stringify(cuenta));
    const pr = await sv(`story_progress?user_id=eq.${U.r2.id}&select=country,runs`);
    const cerradas = await sv(`story_runs?user_id=eq.${U.r2.id}&select=status`);
    check('5 fin simultáneos: una sola conquista (story_progress.runs = 1)', pr.length === 1 && pr[0].runs === 1, JSON.stringify(pr));
    check('5 fin simultáneos: la partida queda cerrada una sola vez (1 fila completada)', cerradas.filter((f) => f.status === 'completada').length === 1, JSON.stringify(cerradas));
  }
  {
    // Resultados contradictorios a la vez: 3 cierres válidos (conquista) + 3 vacíos (derrota/invalida).
    const b = bot(U.r3.seed, 1);
    const rs = await Promise.all([0, 1, 2, 3, 4, 5].map((i) => (i % 2 === 0 ? fin(U.r3, cuerpo_fin(U.r3.run, b)) : fin(U.r3, { run_id: U.r3.run, eventos: [] }))));
    const cuenta = rs.reduce((a, r) => ((a[r.status] = (a[r.status] ?? 0) + 1), a), {});
    info(`6 fin simultáneos con resultados contradictorios: ${JSON.stringify(cuenta)}`);
    check('6 fin contradictorios: exactamente un 200, sin 5xx', cuenta[200] === 1 && rs.every((r) => r.status < 500), JSON.stringify(cuenta));
    const pr = await sv(`story_progress?user_id=eq.${U.r3.id}&select=runs`);
    const filas = await sv(`story_runs?user_id=eq.${U.r3.id}&select=status`);
    check('6 fin contradictorios: estado coherente (una fila cerrada; progreso <= 1 conquista y solo si ganó)', filas.length === 1 && filas[0].status !== 'en_curso' && (pr.length === 0 || (pr.length === 1 && pr[0].runs === 1 && filas[0].status === 'completada')), JSON.stringify({ filas, pr }));
  }

  // ═══ 11. Enumeración con partida cerrada y fugas de semilla ═══
  console.log('\n### 11. Partida ajena cerrada y fuga de semilla');
  {
    const a = await json('POST', '/api/historia/fin', U.beto.token, { run_id: U.bot.run, eventos: [] });
    const b = await json('POST', '/api/historia/fin', U.beto.token, { run_id: crypto.randomUUID(), eventos: [] });
    check('partida ajena YA CERRADA → 404 idéntico al inexistente (no 409)', a.status === 404 && b.status === 404 && a.texto === b.texto, `${a.status} ${b.status}`);
    const ta = [], tb = [];
    for (let i = 0; i < 15; i++) {
      ta.push((await json('POST', '/api/historia/fin', U.beto.token, { run_id: U.bot.run, eventos: [] })).ms);
      tb.push((await json('POST', '/api/historia/fin', U.beto.token, { run_id: crypto.randomUUID(), eventos: [] })).ms);
    }
    const [ma, mb] = [mediana(ta), mediana(tb)];
    check(`tiempos indistinguibles cerrada ajena vs inexistente (medianas ${ma.toFixed(0)} / ${mb.toFixed(0)} ms)`, Math.abs(ma - mb) < Math.max(40, 0.25 * Math.min(ma, mb)), `${ma} ${mb}`);
  }
  {
    const sospechosas = todas.filter((r) => !r.ruta.endsWith('/inicio'));
    const fugas = [];
    for (const r of sospechosas) {
      const cab = [...r.headers.entries()].map(([k, v]) => `${k}: ${v}`).join('\n');
      for (const s of seeds) if (new RegExp(`(^|\\D)${s}(\\D|$)`).test(r.texto + cab)) fugas.push(`${r.ruta} ${r.status}`);
    }
    check(`la semilla (${seeds.size} vistas) no aparece en NINGUNA respuesta distinta de inicio (${sospechosas.length} respuestas revisadas)`, fugas.length === 0, fugas.slice(0, 5).join(' | '));
    const claves = todas.filter((r) => r.status === 200 && r.ruta.endsWith('/fin')).flatMap((r) => Object.keys(r.datos ?? {}));
    check('respuestas de fin solo con status/score/stars/conquistado/progreso (sin seed ni user_id)', claves.every((k) => ['status', 'score', 'stars', 'conquistado', 'progreso', 'puntos_totales', 'desbloqueados_nuevos', 'anclas'].includes(k)), [...new Set(claves)].join(','));
    const errores = todas.filter((r) => r.status >= 400 && r.datos?.error);
    const filtra = errores.filter((r) => /stack|\bat [\w.]+ \(|\.ts:|postgres|supabase|relation |violates|SELECT |INSERT |duplicate key|story_runs|service_role|\buser_id\b/i.test(JSON.stringify(r.datos)));
    check(`los errores JSON (${errores.length}) no filtran trazas, SQL, tablas ni ids internos`, filtra.length === 0, filtra.slice(0, 3).map((r) => `${r.ruta} ${r.status} ${r.texto.slice(0, 80)}`).join(' | '));
    const e5 = todas.filter((r) => r.status >= 500);
    check('ninguna respuesta 5xx en toda la batería', e5.length === 0, e5.slice(0, 5).map((r) => `${r.ruta} ${r.status} ${r.texto.slice(0, 80)}`).join(' | '));
    const sin_limite = todas.filter((r) => r.status === 429).length;
    info(`fin y progreso no tienen límite de ritmo: ${todas.filter((r) => /fin$|progreso$/.test(r.ruta)).length} peticiones a fin/progreso, 429 solo en inicio (${sin_limite} en total)`);
  }

  // ═══ 12. Cuantificación del jugador perfecto (local, sin red) ═══
  console.log('\n### 12. Qué puede lograr un bot (motor local, 200 semillas por nivel)');
  for (const nivel of [1, 2, 3]) {
    for (const err of [0, 0.02, 0.05, 0.1]) {
      let comp = 0, tres = 0, pts = 0, maxv = 0;
      const N = 200;
      for (let s = 1; s <= N; s++) {
        const b = bot(s * 104729 + nivel, nivel, err);
        if (b.res.completada) comp++;
        if (b.res.estrellas === 3) tres++;
        pts += b.res.puntos;
        const d = b.disparos;
        for (let i = 0, j = 0; i < d.length; i++) { while (d[i].t - d[j].t >= 5000) j++; maxv = Math.max(maxv, i - j + 1); }
      }
      info(`nivel ${nivel}, error de puntería ±${err}: completa ${(100 * comp) / N}%, 3★ ${(100 * tres) / N}%, media ${(pts / N).toFixed(0)} pts; máx. disparos en 5 s: ${maxv} (límite del servidor 16)`);
    }
  }
  const t0 = performance.now();
  for (let i = 0; i < 20; i++) bot(i + 1, 3, 0);
  info(`cálculo OFFLINE de una ruta perfecta de nivel 3: ${((performance.now() - t0) / 20).toFixed(0)} ms (el cliente conoce la semilla desde inicio y solo debe esperar el 80 % de la duración antes de enviarla)`);
} catch (e) {
  check('ejecución sin excepción', false, e.stack?.split('\n').slice(0, 3).join(' | ') ?? e.message);
} finally {
  for (const id of ids) await borrar_usuario(id).catch(() => undefined);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* nada */ }
  try {
    const rest_ = await Promise.all(ids.map((id) => sv(`story_runs?user_id=eq.${id}&select=id`)));
    check('limpieza: sin filas residuales de los usuarios qs_* (cascada)', rest_.every((x) => Array.isArray(x) && x.length === 0), JSON.stringify(rest_).slice(0, 100));
  } catch { /* nada */ }
}
const r = resumen();
if (infos.length) console.log(`\n(${infos.length} notas INFO arriba: riesgo residual y mediciones)`);
process.exit(r.fallos.length ? 1 : 0);
