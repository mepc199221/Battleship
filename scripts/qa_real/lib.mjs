// Utilidades de la batería de pruebas reales contra QA (Vercel + Supabase). Lee `.env` (ignorado por git).
// Uso de secretos: solo se envían a Supabase/Vercel; nunca se imprimen.
import fs from 'node:fs';

const env = Object.fromEntries(
  fs.readFileSync(new URL('../../.env', import.meta.url), 'utf8').split(/\r?\n/).filter((l) => /^[A-Za-z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
);
export const BASE = process.env.QA_BASE_URL ?? 'https://battleship-online-qa.vercel.app';
export const BYPASS = process.env.VERCEL_BYPASS ?? env.VERCEL_BYPASS ?? '';
export const SUPABASE_URL = env.SUPABASE_URL;
export const SERVICE = env.SUPABASE_SERVICE_ROLE_KEY;
export const ANON = env.VITE_SUPABASE_ANON_KEY;
const TOKEN = env.SUPABASE_ACCESS_TOKEN;
const REF = env.SUPABASE_PROJECT_REF_QA;
export const DOMINIO = env.AUTH_EMAIL_DOMAIN || 'jugadores.interno';

export const resultados = [];
export function check(nombre, ok, detalle = '') {
  resultados.push({ nombre, ok: Boolean(ok), detalle: String(detalle).slice(0, 300) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${nombre}${detalle && !ok ? '  → ' + String(detalle).slice(0, 300) : ''}`);
  return Boolean(ok);
}

export const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/** Llamada a la API desplegada (con el bypass de la protección de Vercel). */
export async function api(metodo, ruta, { token, cuerpo } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (BYPASS) headers['x-vercel-protection-bypass'] = BYPASS;
  if (token) headers.authorization = `Bearer ${token}`;
  const t0 = Date.now();
  const r = await fetch(BASE + ruta, { method: metodo, headers, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  let datos = null;
  const texto = await r.text();
  try { datos = JSON.parse(texto); } catch { datos = { _texto: texto.slice(0, 200) }; }
  return { status: r.status, datos, ms: Date.now() - t0 };
}

/** SQL con privilegios de administrador (API de gestión de Supabase). Solo lectura salvo que se indique. */
export async function sql(consulta) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query: consulta }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`SQL ${r.status}: ${JSON.stringify(j).slice(0, 300)}`);
  return j;
}

/** Crea un usuario de prueba como lo haría el servidor (admin.createUser con el correo técnico). */
export async function crear_usuario(usuario, clave) {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { apikey: SERVICE, authorization: `Bearer ${SERVICE}`, 'content-type': 'application/json' },
    body: JSON.stringify({ email: `${usuario}@${DOMINIO}`, password: clave, email_confirm: true, user_metadata: { usuario } }),
  });
  const j = await r.json();
  return { status: r.status, id: j.id, error: j.msg ?? j.error_code };
}

export async function borrar_usuario(id) {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: { apikey: SERVICE, authorization: `Bearer ${SERVICE}` } });
  return r.status;
}

export const clave_aleatoria = () => `Qa-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}!`;

/** Flota válida aleatoria en formato `[{id,cells:['A1',...]}]` (sin contacto: solo exige no solapar). */
export function flota_aleatoria(rng = Math.random) {
  const specs = [['carrier', 5], ['battleship', 4], ['cruiser', 3], ['submarine', 3], ['destroyer', 2]];
  const ocupadas = new Set();
  const flota = [];
  for (const [id, len] of specs) {
    for (;;) {
      const horiz = rng() < 0.5;
      const r = Math.floor(rng() * (horiz ? 10 : 11 - len));
      const c = Math.floor(rng() * (horiz ? 11 - len : 10));
      const cells = Array.from({ length: len }, (_, i) => ({ r: r + (horiz ? 0 : i), c: c + (horiz ? i : 0) }));
      const claves = cells.map((x) => `${x.r},${x.c}`);
      if (claves.some((k) => ocupadas.has(k))) continue;
      claves.forEach((k) => ocupadas.add(k));
      flota.push({ id, cells: cells.map((x) => `${'ABCDEFGHIJ'[x.r]}${x.c + 1}`) });
      break;
    }
  }
  return flota;
}

/** Casillas A1..J10 barajadas, para disparar sin repetir. */
export function casillas_barajadas(rng = Math.random) {
  const todas = [];
  for (const f of 'ABCDEFGHIJ') for (let c = 1; c <= 10; c++) todas.push(`${f}${c}`);
  for (let i = todas.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [todas[i], todas[j]] = [todas[j], todas[i]]; }
  return todas;
}

export function resumen() {
  const ok = resultados.filter((r) => r.ok).length;
  console.log(`\n=== ${ok}/${resultados.length} comprobaciones correctas ===`);
  for (const r of resultados.filter((x) => !x.ok)) console.log(`FALLÓ: ${r.nombre} → ${r.detalle}`);
  return { ok, total: resultados.length, fallos: resultados.filter((x) => !x.ok) };
}
