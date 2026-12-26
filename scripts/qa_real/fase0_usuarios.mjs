// Fase 0: crea 4 usuarios de prueba, comprueba perfiles, login correcto/incorrecto y que el registro público falla cerrado.
import fs from 'node:fs';
import { api, borrar_usuario, check, clave_aleatoria, crear_usuario, resumen, sql } from './lib.mjs';

const nombres = ['qa_ana', 'qa_beto', 'qa_cata', 'qa_dani'];
const estado = { usuarios: {} };

// Repetible: borra los usuarios qa_* de ejecuciones anteriores (el borrado en cascada limpia perfiles, salas y mensajes).
for (const u of await sql(`select id from auth.users where email like 'qa\\_%'`)) await borrar_usuario(u.id);

// Registro público: debe rechazarse (Turnstile aún sin configurar → falla cerrado)
const reg = await api('POST', '/api/auth/register', { cuerpo: { usuario: 'qa_intruso', clave: 'Clave-Larga-123', turnstile_token: 'x' } });
check('registro sin Turnstile configurado falla cerrado (no crea cuenta)', reg.status >= 400 && !reg.datos?.access_token, `${reg.status} ${JSON.stringify(reg.datos)}`);
const intruso = await sql(`select count(*)::int as n from auth.users where email like 'qa_intruso%'`);
check('no se creó ningún usuario por el registro rechazado', intruso[0].n === 0);

for (const u of nombres) {
  const clave = clave_aleatoria();
  const c = await crear_usuario(u, clave);
  check(`crear usuario ${u}`, c.status === 200 && c.id, JSON.stringify(c));
  const login = await api('POST', '/api/auth/login', { cuerpo: { usuario: u, clave } });
  check(`login real de ${u}`, login.status === 200 && login.datos.access_token, `${login.status} ${JSON.stringify(login.datos).slice(0, 120)}`);
  estado.usuarios[u] = { id: c.id, clave, token: login.datos.access_token, refresh: login.datos.refresh_token };
}

const mal = await api('POST', '/api/auth/login', { cuerpo: { usuario: 'qa_ana', clave: 'incorrecta-123' } });
check('login con clave incorrecta se rechaza con error estable', mal.status === 401 && mal.datos?.error?.code, `${mal.status} ${JSON.stringify(mal.datos)}`);
const fantasma = await api('POST', '/api/auth/login', { cuerpo: { usuario: 'qa_no_existe', clave: 'incorrecta-123' } });
check('usuario inexistente responde igual que clave incorrecta (o 429 si el límite por IP ya saltó)', (fantasma.status === mal.status && fantasma.datos?.error?.code === mal.datos?.error?.code) || fantasma.status === 429, `${fantasma.status} ${JSON.stringify(fantasma.datos)}`);

const perf = await sql(`select id, nickname, friend_code, general_seed from public.profiles where nickname like 'qa\\_%' order by nickname`);
check('cada usuario tiene su perfil creado automáticamente', perf.length === 4 && perf.every((p) => p.friend_code), JSON.stringify(perf));
for (const p of perf) { estado.usuarios[p.nickname].friend_code = p.friend_code; }

const sin_token = await api('GET', '/api/friends');
check('API sin token → 401', sin_token.status === 401);
const m = await api('GET', '/api/friends', { token: estado.usuarios.qa_ana.token });
check('GET /api/friends con sesión → 200 y mi código', m.status === 200 && m.datos.my_code, `${m.status} ${JSON.stringify(m.datos).slice(0, 160)}`);

fs.writeFileSync(new URL('./.estado.json', import.meta.url), JSON.stringify(estado));
const r = resumen();
process.exit(r.fallos.length ? 1 : 0);
