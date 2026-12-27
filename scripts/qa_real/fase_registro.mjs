// Registro REAL por el sistema (QA_BASE_URL, sin bypass): crea cuentas por la API y por el navegador y contrasta lo guardado en la base.
import fs from 'node:fs';
import { chromium } from '@playwright/test';
import { check, resumen, sql, borrar_usuario } from './lib.mjs';

const BASE = process.env.QA_BASE_URL;
const post = (ruta, cuerpo, h = {}) => fetch(BASE + ruta, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(cuerpo) });
const json = async (r) => { const t = await r.text(); try { return JSON.parse(t); } catch { return { raw: t }; } };
const sufijo = Math.random().toString(36).slice(2, 6);
const u1 = `qa_reg${sufijo}`, u2 = `qa_ui${sufijo}`;
const CLAVE = `Reg-${Math.random().toString(36).slice(2, 8)}-Z7!`;
const creados = [];

try {
  console.log('### A. Registro por la API');
  const r = await post('/api/auth/register', { usuario: u1, clave: CLAVE });
  const j = await json(r);
  check('A1 el registro crea la cuenta (201) y entrega sesión', r.status === 201 && j.access_token && j.refresh_token, `${r.status} ${JSON.stringify(j).slice(0, 120)}`);
  const [au] = await sql(`select id,email,encrypted_password,email_confirmed_at is not null conf,raw_user_meta_data->>'usuario' meta_usuario,created_at from auth.users where email='${u1}@jugadores.interno'`);
  if (au) creados.push(au.id);
  check('A2 la cuenta existe en la base de usuarios con uuid generado', /^[0-9a-f-]{36}$/.test(au?.id ?? ''), au?.id);
  check('A3 la clave quedó como hash bcrypt, no en claro', /^\$2[aby]\$\d{2}\$.{53}$/.test(au?.encrypted_password ?? '') && !au.encrypted_password.includes(CLAVE));
  check('A4 el usuario guardado coincide con el pedido (en minúsculas)', au?.meta_usuario === u1.toLowerCase(), au?.meta_usuario);
  check('A5 el uuid de la sesión entregada es el de la cuenta creada', JSON.parse(Buffer.from(j.access_token.split('.')[1], 'base64url').toString()).sub === au?.id);
  const [pf] = await sql(`select id,nickname,friend_code,general_seed,created_at from public.profiles where id='${au?.id}'`).catch(() => [null]);
  check('A6 el perfil se creó solo, enlazado por ese uuid', pf?.id === au?.id, JSON.stringify(pf));
  check('A7 el perfil trae código de amigo (8 caracteres) y sus datos básicos', /^[A-Z0-9]{8}$/.test(pf?.friend_code ?? ''), pf?.friend_code);
  const login = await post('/api/auth/login', { usuario: u1, clave: CLAVE }); const lj = await json(login);
  check('A8 puede iniciar sesión con la clave que registró', login.status === 200 && lj.access_token);
  const perfil = await fetch(BASE + '/api/friends', { headers: { authorization: `Bearer ${lj.access_token}` } }); const pj = await json(perfil);
  check('A9 la API devuelve SU apodo y SU código de amigo, iguales a lo guardado en la base', perfil.status === 200 && pj.my_code === pf?.friend_code && String(pj.my_nickname ?? '').toLowerCase().includes(u1.toLowerCase().slice(0, 6)), `${perfil.status} ${JSON.stringify(pj).slice(0, 160)} base=${pf?.friend_code}/${pf?.nickname}`);

  console.log('### B. Reglas del registro');
  const dup = await post('/api/auth/register', { usuario: u1, clave: CLAVE });
  check('B1 usuario repetido → rechazado (usuario_en_uso)', dup.status === 409, `${dup.status} ${(await json(dup)).error?.code}`);
  const dupMay = await post('/api/auth/register', { usuario: u1.toUpperCase(), clave: CLAVE });
  check('B2 el mismo usuario con MAYÚSCULAS también se rechaza (no distingue)', [409, 400].includes(dupMay.status), String(dupMay.status));
  for (const [n, usuario] of [['con espacios', 'ab cd'], ['con tilde', 'ñandú1'], ['muy largo', 'a'.repeat(20)], ['caracteres raros', 'a;b--c'], ['inyección', "x' or '1'='1"]]) {
    const x = await post('/api/auth/register', { usuario, clave: CLAVE });
    check(`B3 usuario ${n} → 400 y no se crea`, x.status === 400, String(x.status));
  }
  const [{ n }] = await sql(`select count(*)::int n from auth.users where email like 'ab cd%' or email like '%or ''1''%'`);
  check('B4 ningún usuario inválido llegó a la base', n === 0);
  const debil = await post('/api/auth/register', { usuario: `qa_w${sufijo}`, clave: 'password1' });
  check('B5 clave débil → rechazada por el servidor', debil.status === 400, `${debil.status} ${(await json(debil)).error?.code}`);

  console.log('### C. Registro por el navegador (formulario real)');
  const b = await chromium.launch({ headless: true });
  const ctx = await b.newContext();
  await ctx.addInitScript(() => localStorage.setItem('battleship.tour_visto', '1'));
  const pg = await ctx.newPage();
  try {
    await pg.goto(BASE + '/'); await pg.getByTestId('home-start-online').click();
    await pg.getByTestId('auth-tab-registro').click().catch(() => {});
    await pg.getByTestId('auth-usuario').fill(u2); await pg.getByTestId('auth-clave').fill(CLAVE);
    const conf = pg.getByTestId('auth-clave-confirm'); if (await conf.count()) await conf.fill(CLAVE);
    await pg.getByTestId('auth-submit').click();
    const entro = await pg.getByTestId('online-menu').waitFor({ timeout: 25000 }).then(() => true, () => false);
    const alertas = (await pg.locator('[role=alert]').allTextContents()).join('|');
    check('C1 el formulario crea la cuenta y entra al menú online', entro, alertas);
    const [au2] = await sql(`select id,encrypted_password from auth.users where email='${u2}@jugadores.interno'`);
    if (au2) creados.push(au2.id);
    check('C2 la cuenta del formulario quedó en la base con hash bcrypt', /^\$2[aby]\$/.test(au2?.encrypted_password ?? ''));
    const [pf2] = await sql(`select id from public.profiles where id='${au2?.id}'`).catch(() => [null]);
    check('C3 y con su perfil creado', Boolean(pf2));
    await pg.getByTestId('online-menu-friends').click();
    check('C4 ya ve su código de amigo para invitar', (await pg.getByTestId('my-friend-code').waitFor({ timeout: 15000 }).then(() => true, () => false)) && /^[A-Z0-9]{8}$/.test((await pg.getByTestId('my-friend-code').textContent()) ?? ''));
  } finally { await b.close(); }

  console.log('### D. Límite de registros por IP');
  console.log('  INFO tope de 5 cuentas por IP y hora; esta fase crea 2 y no lo agota');
} finally {
  for (const id of creados) await borrar_usuario(id);
  const [{ n }] = await sql(`select count(*)::int n from auth.users where email like 'qa_reg${sufijo}%' or email like 'qa_ui${sufijo}%'`);
  check('LIMPIEZA las cuentas de prueba se eliminaron (y su perfil, en cascada)', n === 0);
  fs.writeFileSync(new URL('./.resultado_registro.json', import.meta.url), JSON.stringify(resumen()));
}
process.exit(0);
