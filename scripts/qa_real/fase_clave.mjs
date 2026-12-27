// Seguridad de la CLAVE (QA_BASE_URL, SIN cabecera de bypass): tránsito, almacenamiento, validación en el servidor y fugas.
import tls from 'node:tls';
import fs from 'node:fs';
import { chromium } from '@playwright/test';
import { check, resumen, sql, crear_usuario, borrar_usuario, SUPABASE_URL, SERVICE } from './lib.mjs';

const BASE = process.env.QA_BASE_URL;
const host = new URL(BASE).host;
const post = (ruta, cuerpo, extra = {}) => fetch(BASE + ruta, { method: 'POST', headers: { 'content-type': 'application/json', ...extra }, body: JSON.stringify(cuerpo), redirect: 'manual' });
const json = async (r) => { const t = await r.text(); try { return { t, j: JSON.parse(t) }; } catch { return { t, j: null }; } };
const CLAVE = `Zz-${Math.random().toString(36).slice(2, 8)}-Q9!x`;
const CLAVE2 = CLAVE; // mismo valor para dos cuentas: los hashes deben diferir (sal)

console.log('### A. Clave en tránsito');
const http = await fetch(`http://${host}/api/auth/login`, { method: 'POST', body: '{}', redirect: 'manual' }).catch((e) => ({ status: 0, headers: new Headers(), err: e.message }));
check('A1 http:// redirige a https:// (la clave nunca viaja en claro)', [301, 302, 307, 308].includes(http.status) && String(http.headers.get('location')).startsWith('https://'), `${http.status} ${http.headers.get('location') ?? ''}`);
const r0 = await post('/api/auth/login', { usuario: 'no_existe_x', clave: 'abc12345' });
check('A2 HSTS activo con includeSubDomains', /max-age=\d{7,}/.test(r0.headers.get('strict-transport-security') ?? '') && /includeSubDomains/i.test(r0.headers.get('strict-transport-security') ?? ''), r0.headers.get('strict-transport-security'));
check('A3 las respuestas de autenticación no se guardan en caché (no-store)', /no-store/.test(r0.headers.get('cache-control') ?? ''), r0.headers.get('cache-control'));
const tlsVer = (min, max) => new Promise((res) => { const s = tls.connect({ host, port: 443, servername: host, minVersion: min, maxVersion: max }, () => { const v = s.getProtocol(); s.end(); res(v); }); s.on('error', (e) => res('rechazado:' + e.code)); });
const v13 = await tlsVer('TLSv1.2', 'TLSv1.3');
check('A4 TLS moderno negociado (1.2 o 1.3)', /TLSv1\.[23]/.test(v13), v13);
const v11 = await tlsVer('TLSv1', 'TLSv1.1');
check('A5 TLS 1.0 / 1.1 rechazado', String(v11).startsWith('rechazado'), v11);
const g = await fetch(`${BASE}/api/auth/login?usuario=x&clave=${CLAVE}`, { method: 'GET', redirect: 'manual' });
check('A6 el login no acepta la clave por URL (GET → 405)', g.status === 405, String(g.status));

console.log('### B. Almacenamiento: hash con sal, nunca la clave');
const u1 = `qa_pw${Math.random().toString(36).slice(2, 7)}`, u2 = `qa_pw${Math.random().toString(36).slice(2, 7)}`;
const a = await crear_usuario(u1, CLAVE), b = await crear_usuario(u2, CLAVE2);
try {
  const filas = await sql(`select id, encrypted_password from auth.users where id in ('${a.id}','${b.id}') order by email`);
  const h = Object.fromEntries(filas.map((f) => [f.id, f.encrypted_password]));
  check('B1 la clave se guarda como hash bcrypt ($2a/$2b, 60 car.), no en claro', Object.values(h).every((x) => /^\$2[aby]\$\d{2}\$.{53}$/.test(x)), Object.values(h).map((x) => x.slice(0, 7)).join(','));
  check('B2 el hash no contiene la clave', Object.values(h).every((x) => !x.includes(CLAVE)));
  check('B3 dos cuentas con LA MISMA clave tienen hashes distintos (sal única por cuenta)', h[a.id] !== h[b.id]);
  check('B4 el identificador del usuario es un uuid generado al registrarse', /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(a.id), a.id);
  const [p] = await sql(`select count(*)::int n from public.profiles where id='${a.id}'`);
  check('B5 el perfil público se enlaza por ese uuid y no guarda ninguna clave', p.n === 1);
  const cols = await sql(`select table_name,column_name from information_schema.columns where table_schema='public' and (column_name ~* '(pass|clave|secret|hash|pwd)')`);
  check('B6 ninguna tabla pública tiene columnas de clave/secreto', cols.length === 0, JSON.stringify(cols));
  const tablas = (await sql(`select tablename from pg_tables where schemaname='public'`)).map((t) => t.tablename);
  let fuga = [];
  for (const t of tablas) { const [r] = await sql(`select count(*)::int n from public."${t}" x where x::text like '%${CLAVE}%'`); if (r.n) fuga.push(t); }
  check('B7 la clave no aparece en el contenido de ninguna tabla pública', fuga.length === 0, fuga.join(','));
  const [m] = await sql(`select count(*)::int n from auth.users where raw_user_meta_data::text like '%${CLAVE}%' or raw_app_meta_data::text like '%${CLAVE}%'`);
  check('B8 la clave tampoco está en los metadatos del usuario', m.n === 0);

  console.log('### C. Verificación en el backend');
  const ok = await post('/api/auth/login', { usuario: u1, clave: CLAVE }); const okj = await json(ok);
  check('C1 login con la clave correcta → 200 con tokens', ok.status === 200 && okj.j?.access_token, String(ok.status));
  check('C2 la respuesta no devuelve la clave ni ningún hash', !okj.t.includes(CLAVE) && !/\$2[aby]\$/.test(okj.t) && !JSON.stringify([...ok.headers]).includes(CLAVE));
  const mal = await post('/api/auth/login', { usuario: u1, clave: CLAVE + 'x' }); const malj = await json(mal);
  const noex = await post('/api/auth/login', { usuario: 'usuario_inexistente_1', clave: CLAVE }); const noexj = await json(noex);
  check('C3 clave incorrecta → 401 y el mismo mensaje que un usuario inexistente (sin enumerar cuentas)', mal.status === 401 && noex.status === 401 && malj.j?.error?.message === noexj.j?.error?.message, `${mal.status}/${noex.status}`);
  check('C4 el error no repite la clave enviada', !malj.t.includes(CLAVE));
  const otra = await post('/api/auth/login', { usuario: u2, clave: CLAVE + 'x' });
  check('C5 la clave de una cuenta no sirve en la de otra aunque sean iguales (cada hash con su sal)', (await post('/api/auth/login', { usuario: u2, clave: CLAVE })).status === 200 && otra.status === 401);
  // Cambio de clave: exige la actual y guarda un hash nuevo
  const tok = okj.j.access_token;
  const sinActual = await post('/api/auth/change-password', { clave_actual: 'incorrecta-123', clave_nueva: 'Nueva-Clave-77!' }, { authorization: `Bearer ${tok}` });
  check('C6 cambiar la clave exige comprobar la actual en el servidor', sinActual.status === 401 || sinActual.status === 403, String(sinActual.status));
  const [antes] = await sql(`select encrypted_password h from auth.users where id='${a.id}'`);
  const cambio = await post('/api/auth/change-password', { clave_actual: CLAVE, clave_nueva: 'Nueva-Clave-77!' }, { authorization: `Bearer ${tok}` });
  const [despues] = await sql(`select encrypted_password h from auth.users where id='${a.id}'`);
  check('C7 cambio correcto → nuevo hash distinto y la clave vieja deja de servir', cambio.status === 200 && antes.h !== despues.h && (await post('/api/auth/login', { usuario: u1, clave: CLAVE })).status === 401 && (await post('/api/auth/login', { usuario: u1, clave: 'Nueva-Clave-77!' })).status === 200, String(cambio.status));
} finally { await borrar_usuario(a.id); await borrar_usuario(b.id); }

console.log('### D. Validación en el servidor (saltándose la interfaz)');
const casos = [['corta', 'Ab1!'], ['común', '12345678'], ['común con mayúsculas', 'PassWord123'.toLowerCase() === 'password123' ? 'PASSWORD123' : 'x'], ['igual al usuario', 'mepc1992x'], ['vacía', ''], ['solo espacios', '        '], ['un solo carácter repetido', 'aaaaaaaaaa'], ['demasiado larga (>72)', 'A1!' + 'x'.repeat(80)], ['más de 72 bytes en pocos caracteres', 'Aa1!' + '🔒'.repeat(25)]];
for (const [nombre, clave] of casos) {
  const r = await post('/api/auth/register', { usuario: 'mepc1992x', clave, turnstile_token: 'x' }); const j = await json(r);
  check(`D ${nombre}: el servidor la rechaza (clave_invalida) y no crea la cuenta`, r.status === 400 && j.j?.error?.code === 'clave_invalida', `${r.status} ${j.j?.error?.code}`);
}
for (const [nombre, clave] of [['número', 12345678], ['objeto', { a: 1 }], ['lista', ['abcdefgh1']], ['null', null]]) {
  const r = await post('/api/auth/register', { usuario: 'mepc1992x', clave }); const j = await json(r);
  check(`D tipo ${nombre}: rechazado con 400`, r.status === 400, `${r.status} ${j.j?.error?.code}`);
}
const [{ n: existe }] = await sql(`select count(*)::int n from auth.users where email like 'mepc1992x@%'`);
check('D ninguna de esas peticiones creó la cuenta', existe === 0);
const ok2 = await post('/api/auth/register', { usuario: 'mepc1992x', clave: 'Qwerty01!', turnstile_token: 'x' }); const ok2j = await json(ok2);
console.log(`  INFO «Qwerty01!» supera la validación de clave; el registro responde ${ok2.status} ${ok2j.j?.error?.code} (anti-bots)`);

console.log('### E. Navegador: la clave no se guarda ni se filtra');
const b2 = await chromium.launch({ headless: true });
const ctx = await b2.newContext();
await ctx.addInitScript(() => localStorage.setItem('battleship.tour_visto', '1'));
const pg = await ctx.newPage();
const u3 = `qa_pw${Math.random().toString(36).slice(2, 7)}`; const c3 = await crear_usuario(u3, CLAVE);
const peticiones = [];
pg.on('request', (r) => peticiones.push({ url: r.url(), metodo: r.method(), post: r.postData() ?? '' }));
try {
  await pg.goto(BASE + '/'); await pg.getByTestId('home-start-online').click();
  const tipo = await pg.getByTestId('auth-clave').getAttribute('type');
  await pg.getByTestId('auth-usuario').fill(u3); await pg.getByTestId('auth-clave').fill(CLAVE); await pg.getByTestId('auth-submit').click();
  await pg.getByTestId('online-menu').waitFor({ timeout: 20000 });
  check('E1 el campo de clave es de tipo password (oculto)', tipo === 'password', String(tipo));
  const almacen = await pg.evaluate(() => JSON.stringify({ l: { ...localStorage }, s: { ...sessionStorage }, c: document.cookie }));
  check('E2 la clave no queda en localStorage, sessionStorage ni cookies', !almacen.includes(CLAVE));
  check('E3 la clave solo se envió por POST al backend, por https y nunca en una URL', peticiones.every((p) => !p.url.includes(CLAVE)) && peticiones.filter((p) => p.post.includes(CLAVE)).every((p) => p.metodo === 'POST' && p.url.startsWith('https://') && /\/api\/auth\/login$/.test(p.url)), JSON.stringify(peticiones.filter((p) => p.post.includes(CLAVE)).map((p) => p.url)));
  check('E4 la clave no se envió a ningún dominio de terceros', peticiones.filter((p) => p.post.includes(CLAVE)).every((p) => new URL(p.url).host === host));
  const html = await pg.content();
  check('E5 la clave no aparece en el HTML de la página', !html.includes(CLAVE));
} finally { await b2.close(); await borrar_usuario(c3.id); }

fs.writeFileSync(new URL('./.resultado_clave.json', import.meta.url), JSON.stringify(resumen()));
process.exit(0);
