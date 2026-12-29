// Renovación de sesión contra QA (acción refresh). NO ejecutar contra producción. Usuario desechable, borrado al final.
import { BASE, api, borrar_usuario, check, clave_aleatoria, crear_usuario, dormir, resumen } from './lib.mjs';

if (/battleship-online\.vercel\.app|mepc/i.test(BASE) && !process.env.QA_PERMITIR_PROD) {
  console.error('Rechazado: QA_BASE_URL parece producción.');
  process.exit(2);
}
let id = null;
try {
  const clave = clave_aleatoria();
  const u = `qr_${Math.random().toString(36).slice(2, 8)}`;
  const c = await crear_usuario(u, clave);
  id = c.id;
  const l = await api('POST', '/api/auth/login', { cuerpo: { usuario: u, clave } });
  const rt = l.datos?.refresh_token;
  check('login entrega refresh_token', l.status === 200 && typeof rt === 'string');
  const r1 = await api('POST', '/api/auth/refresh', { cuerpo: { refresh_token: rt } });
  const nuevo = r1.datos;
  check('refresh válido: 200 con tokens nuevos', r1.status === 200 && !!nuevo?.access_token && !!nuevo?.refresh_token && nuevo.refresh_token !== rt);
  const p = await api('GET', '/api/historia/progreso', { token: nuevo?.access_token });
  check('el access_token nuevo sirve (progreso 200)', p.status === 200);
  // Supabase tolera reutilizar el token padre inmediato; un token de hace dos rotaciones ya no debe valer.
  const rot = await api('POST', '/api/auth/refresh', { cuerpo: { refresh_token: nuevo?.refresh_token } });
  await dormir(13000);
  const r2 = await api('POST', '/api/auth/refresh', { cuerpo: { refresh_token: rt } });
  check('el refresh de hace dos rotaciones ya no vale: 401 sesion_invalida', r2.status === 401 && r2.datos?.error?.code === 'sesion_invalida', `${r2.status}`);
  check('la respuesta de error no repite el token', !JSON.stringify(r2.datos).includes(rt));
  const r3 = await api('POST', '/api/auth/refresh', { cuerpo: { refresh_token: 'x'.repeat(40) } });
  check('token inventado: 401 genérico', r3.status === 401 && r3.datos?.error?.code === 'sesion_invalida', `${r3.status}`);
  check('cuerpo mal formado: 400', (await api('POST', '/api/auth/refresh', { cuerpo: { refresh_token: 5 } })).status === 400);
  check('sin cuerpo: 400', (await api('POST', '/api/auth/refresh', { cuerpo: {} })).status === 400);
  check('GET no permitido', (await api('GET', '/api/auth/refresh')).status === 405);
  const r4 = await api('POST', '/api/auth/refresh', { cuerpo: { refresh_token: rot.datos?.refresh_token } });
  check('el refresh más reciente sigue encadenando', r4.status === 200 && r4.datos?.access_token);
} finally {
  if (id) await borrar_usuario(id);
}
resumen();
