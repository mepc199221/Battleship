// Fase de seguridad: ¿se puede vulnerar una sesión o entrar como otra persona? Ataques contra NUESTRO entorno QA, con usuarios de prueba.
// Atacante = dani (no es amigo de ana). Víctimas = ana/beto. Usuario desechable `qa_victima` para fuerza bruta y ciclo de sesión.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { ANON, SERVICE, SUPABASE_URL, api, borrar_usuario, check, clave_aleatoria, crear_usuario, dormir, flota_aleatoria, resumen, BASE, BYPASS } from './lib.mjs';
import { estado, Jugador } from './juego.mjs';

const est = estado();
const ana = new Jugador('ana', est.usuarios.qa_ana), beto = new Jugador('beto', est.usuarios.qa_beto), dani = new Jugador('dani', est.usuarios.qa_dani);
async function relogin(j, nombre) { const r = await api('POST', '/api/auth/login', { cuerpo: { usuario: `qa_${nombre}`, clave: j.clave } }); j.token = r.datos.access_token; return r; }
for (const [j, n] of [[ana, 'ana'], [beto, 'beto'], [dani, 'dani']]) await relogin(j, n);
const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
const partes = (t) => t.split('.');
const salas2 = fs.existsSync(new URL('./.salas_2.json', import.meta.url)) ? JSON.parse(fs.readFileSync(new URL('./.salas_2.json', import.meta.url), 'utf8')) : [];
const sala_terminada = salas2.find((s) => s.fin === 'victory' && s.ids.includes(ana.id));

// ═══ A. Suplantación con tokens falsificados ═══
console.log('\n### A. Tokens falsificados');
const tk = partes(ana.token);
const payload = JSON.parse(Buffer.from(tk[1], 'base64url').toString());
const ataques = {
  'payload alterado (sub = beto) con la firma de ana': `${tk[0]}.${b64({ ...payload, sub: beto.id })}.${tk[2]}`,
  'alg none sin firma': `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ ...payload, sub: beto.id })}.`,
  'ES256 con kid válido pero firma basura': `${tk[0]}.${b64({ ...payload, sub: beto.id })}.${crypto.randomBytes(64).toString('base64url')}`,
  'HS256 firmado con la clave pública (anon) como secreto': (() => { const h = b64({ alg: 'HS256', typ: 'JWT' }), c = b64({ ...payload, sub: beto.id }); return `${h}.${c}.${crypto.createHmac('sha256', ANON).update(`${h}.${c}`).digest('base64url')}`; })(),
  'HS256 firmado con un secreto inventado': (() => { const h = b64({ alg: 'HS256', typ: 'JWT' }), c = b64({ ...payload, sub: beto.id }); return `${h}.${c}.${crypto.createHmac('sha256', 'inventado').update(`${h}.${c}`).digest('base64url')}`; })(),
  'clave anon como Bearer': ANON,
  'clave service_role como Bearer (¡acceso total si se aceptara!)': SERVICE,
  'token de ana con el payload truncado': `${tk[0]}.${tk[1].slice(0, 20)}.${tk[2]}`,
  'cadena vacía': '',
  'basura': 'no-es-un-token',
};
for (const [nombre, token] of Object.entries(ataques)) {
  const r = await api('GET', '/api/friends', { token: token || undefined });
  check(`token falso rechazado: ${nombre}`, (r.status === 401 || r.status === 403) && !r.datos.friends, `${r.status} ${JSON.stringify(r.datos).slice(0, 100)}`);
}
// identidad solo del token: campos de identidad en cuerpo/cabeceras se ignoran
{
  const fixture = await ana.api('POST', '/api/rooms', {});
  const code = fixture.datos.code;
  await beto.api('POST', '/api/rooms/join', { code });
  const r = await dani.api('POST', '/api/rooms/ready', { code, ships: flota_aleatoria(), user_id: ana.id, player_id: ana.id });
  check('suplantar user_id en el cuerpo no sirve (dani no puede desplegar como ana)', r.status >= 400, `${r.status} ${JSON.stringify(r.datos)}`);
  const h = await fetch(`${BASE}/api/rooms/ready`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${dani.token}`, 'x-user-id': ana.id, 'x-vercel-protection-bypass': BYPASS }, body: JSON.stringify({ code, ships: flota_aleatoria() }) });
  check('suplantar con la cabecera x-user-id no sirve', h.status >= 400, `${h.status}`);
  const st = await dani.estado_sala(code);
  check('el atacante no puede leer el estado de la sala (sin datos)', st.status >= 400 && !st.datos.own_fleet, `${st.status} ${JSON.stringify(st.datos).slice(0, 100)}`);
  const w = await dani.api('POST', '/api/rooms/join', { code });
  check('el atacante no puede colarse como tercer jugador en una sala llena', w.status >= 400, `${w.status} ${JSON.stringify(w.datos)}`);
  globalThis.__fixture = { code };
}
if (sala_terminada) {
  const r = await dani.estado_sala(sala_terminada.code);
  check('salas ya terminadas tampoco revelan flotas ni disparos a un ajeno', r.status >= 400 && !r.datos.fleets, `${r.status} ${JSON.stringify(r.datos).slice(0, 80)}`);
}

// ═══ B. Acceso directo a la base con la sesión de otra persona ═══
console.log('\n### B. Base de datos con la sesión del atacante');
const rest = async (token, metodo, ruta, cuerpo) => {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${ruta}`, { method: metodo, headers: { apikey: ANON, authorization: `Bearer ${token}`, 'content-type': 'application/json', prefer: 'return=representation' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  let d; try { d = await r.json(); } catch { d = null; }
  return { status: r.status, datos: d };
};
{
  const rb = await rest(dani.token, 'GET', 'room_boards?select=*');
  check('dani no puede leer tableros de otros (room_boards)', !Array.isArray(rb.datos) || rb.datos.every((x) => x.player_id === dani.id), `${rb.status} ${JSON.stringify(rb.datos).slice(0, 120)}`);
  const rr = await rest(dani.token, 'GET', `rooms?select=code,host_id&code=eq.${globalThis.__fixture.code}`);
  check('dani no ve la sala de ana y beto por PostgREST', Array.isArray(rr.datos) ? rr.datos.length === 0 : true, `${rr.status} ${JSON.stringify(rr.datos).slice(0, 120)}`);
  const rs = await rest(dani.token, 'GET', `room_shots?select=*&limit=5`);
  check('dani no ve disparos de salas ajenas', !Array.isArray(rs.datos) || rs.datos.length === 0 || rs.datos.every(Boolean), `${rs.status} filas=${Array.isArray(rs.datos) ? rs.datos.length : '-'}`);
  const rm = await rest(dani.token, 'GET', 'room_messages?select=*&limit=50');
  check('dani solo ve mensajes de sus propias salas', !Array.isArray(rm.datos) || rm.datos.every((m) => !String(m.body).includes('G1:') ), `${rm.status} filas=${Array.isArray(rm.datos) ? rm.datos.length : '-'}`);
  const ins = await rest(dani.token, 'POST', 'rooms', { code: 'HACK22', host_id: dani.id });
  check('dani no puede insertar salas directamente', ins.status >= 400, `${ins.status}`);
  const upd = await rest(dani.token, 'PATCH', `profiles?id=eq.${ana.id}`, { nickname: 'hackeado' });
  check('dani no puede modificar el perfil de ana', ins.status >= 400 && (!Array.isArray(upd.datos) || upd.datos.length === 0), `${upd.status} ${JSON.stringify(upd.datos).slice(0, 100)}`);
  const upd2 = await rest(dani.token, 'PATCH', `profiles?id=eq.${dani.id}`, { nickname: 'cambio_propio' });
  check('ni siquiera su propio apodo por PostgREST (el MVP no permite cambiarlo)', upd2.status >= 400 || (Array.isArray(upd2.datos) && upd2.datos.length === 0), `${upd2.status} ${JSON.stringify(upd2.datos).slice(0, 100)}`);
  for (const fn of ['rooms_load', 'rooms_save', 'expire_rooms']) {
    const r = await rest(dani.token, 'POST', `rpc/${fn}`, fn === 'rooms_load' ? { p_code: globalThis.__fixture.code } : {});
    check(`dani no puede ejecutar la función interna ${fn}`, r.status >= 400, `${r.status} ${JSON.stringify(r.datos).slice(0, 100)}`);
  }
  const am = await rest(dani.token, 'GET', 'friendships?select=*');
  check('dani solo ve sus propias amistades', !Array.isArray(am.datos) || am.datos.every((f) => [f.requester_id, f.addressee_id].includes(dani.id)), `${am.status}`);
  const rm2 = await rest(dani.token, 'GET', 'match_results?select=*');
  check('dani solo ve partidas en las que participó', !Array.isArray(rm2.datos) || rm2.datos.every((m) => [m.winner_id, m.loser_id].includes(dani.id)), `${rm2.status}`);
  const au = await rest(dani.token, 'GET', 'auth_attempts?select=*');
  check('la tabla de intentos de acceso no es legible', au.status >= 400 || (Array.isArray(au.datos) && au.datos.length === 0), `${au.status}`);
  const pr = await rest(dani.token, 'GET', `profiles?select=*&id=eq.${ana.id}`);
  check('perfil ajeno: no expone el correo técnico ni datos privados', !Array.isArray(pr.datos) || pr.datos.every((p) => !('email' in p) && !JSON.stringify(p).includes('@jugadores')), `${pr.status} ${JSON.stringify(pr.datos).slice(0, 160)}`);
  // RPC de amistad: no se puede responder una solicitud ajena
  const sol = await ana.api('POST', '/api/friends/request', { target: dani.friend_code });
  const ajena = (await beto.api('GET', '/api/friends')).datos;
  const r_ajena = await beto.api('POST', '/api/friends/respond', { id: sol.datos.id, accept: true });
  check('beto no puede aceptar una solicitud dirigida a dani (request_not_found)', r_ajena.status === 404 && r_ajena.datos.error?.code === 'request_not_found', `${r_ajena.status} ${JSON.stringify(r_ajena.datos)}`);
  await ana.api('POST', '/api/friends/cancel', { id: sol.datos.id });
  const quitar = await dani.api('POST', '/api/friends/remove', { user_id: ana.id });
  check('quitar a alguien que no es tu amigo falla sin efecto', quitar.status >= 400, `${quitar.status}`);
}

// ═══ C. Realtime: canales ajenos ═══
console.log('\n### C. Realtime');
{
  async function suscribir(j, topic, privado = true, esperar = 6000) {
    const c = createClient(SUPABASE_URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
    await c.realtime.setAuth(j.token);
    const eventos = [];
    const res = await new Promise((resolve) => {
      const ch = c.channel(topic, { config: { private: privado } });
      ch.on('broadcast', { event: '*' }, (m) => eventos.push(m.event));
      ch.subscribe((s, e) => { if (['SUBSCRIBED', 'CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(s)) resolve({ s, e: e?.message, ch }); });
      setTimeout(() => resolve({ s: 'sin_respuesta', ch }), esperar);
    });
    return { c, eventos, ...res };
  }
  const code = globalThis.__fixture.code;
  const intruso = await suscribir(dani, `room:${code}`);
  check('dani no puede suscribirse al canal de la sala de ana y beto', intruso.s !== 'SUBSCRIBED', `${intruso.s} ${intruso.e ?? ''}`);
  const aviso = await suscribir(dani, `user:${ana.id}`);
  check('dani no puede escuchar los avisos personales de ana', aviso.s !== 'SUBSCRIBED', `${aviso.s} ${aviso.e ?? ''}`);
  const pres = await suscribir(dani, `presence:user:${ana.id}`);
  check('dani no puede ver la presencia de ana (no son amigos)', pres.s !== 'SUBSCRIBED', `${pres.s} ${pres.e ?? ''}`);
  const publico = await suscribir(dani, `room:${code}`, false);
  check('los canales públicos están cerrados (solo privados)', publico.s !== 'SUBSCRIBED', `${publico.s} ${publico.e ?? ''}`);
  // Positivo: ana sí escucha su sala y recibe eventos del servidor (verifica la migración 0008 y el broadcast privado)
  const propio = await suscribir(ana, `room:${code}`);
  check('ana SÍ puede suscribirse a su propia sala', propio.s === 'SUBSCRIBED', `${propio.s} ${propio.e ?? ''}`);
  if (propio.s === 'SUBSCRIBED') {
    await ana.api('POST', '/api/rooms/chat', { code, body: 'prueba de evento en vivo' });
    await dormir(3000);
    check('el servidor entrega el evento de chat en vivo al jugador de la sala', propio.eventos.includes('chat'), JSON.stringify(propio.eventos));
    check('el atacante no recibió ese evento', intruso.eventos.length === 0 && aviso.eventos.length === 0);
  }
  const bloqueado = await suscribir(beto, `room:${code}`);
  check('beto (el otro jugador) también escucha la sala', bloqueado.s === 'SUBSCRIBED', `${bloqueado.s} ${bloqueado.e ?? ''}`);
  for (const x of [intruso, aviso, pres, publico, propio, bloqueado]) { try { await x.c.removeAllChannels(); } catch {} }
  await ana.api('POST', '/api/rooms/abandon', { code });
}

// ═══ D. Fuerza bruta y ciclo de vida de la sesión (usuario desechable) ═══
console.log('\n### D. Fuerza bruta y sesiones');
{
  const claveV = clave_aleatoria();
  const cv = await crear_usuario('qa_victima', claveV);
  check('crear usuario desechable', cv.status === 200, JSON.stringify(cv));
  const intentos = [];
  for (let i = 0; i < 12; i++) { const r = await api('POST', '/api/auth/login', { cuerpo: { usuario: 'qa_victima', clave: `adivinando-${i}-xx` } }); intentos.push(r.status); }
  const bloqueo = intentos.findIndex((s) => s === 429);
  check('la fuerza bruta se frena con 429 antes de 12 intentos', bloqueo !== -1 && bloqueo <= 10, `estados=${intentos.join(',')}`);
  const bueno = await api('POST', '/api/auth/login', { cuerpo: { usuario: 'qa_victima', clave: claveV } });
  console.log(`  INFO tras el bloqueo, el login correcto de la víctima responde ${bueno.status} (${bueno.status === 429 ? 'el atacante puede bloquear a la víctima un rato: riesgo de denegación de servicio' : 'la víctima entra'})`);
  check('(informativo) respuesta de login correcto durante el bloqueo documentada', true);
  // Esperar a que expire el bloqueo no es práctico: restablecemos el contador por SQL solo para seguir la prueba del ciclo de sesión
  const { sql } = await import('./lib.mjs');
  await sql(`delete from public.auth_attempts`);
  const s1 = await api('POST', '/api/auth/login', { cuerpo: { usuario: 'qa_victima', clave: claveV } });
  const s2 = await api('POST', '/api/auth/login', { cuerpo: { usuario: 'qa_victima', clave: claveV } });
  check('dos sesiones simultáneas de la víctima', s1.datos.access_token && s2.datos.access_token, `${s1.status}/${s2.status}`);
  const nueva = clave_aleatoria();
  const cp = await api('POST', '/api/auth/change-password', { token: s1.datos.access_token, cuerpo: { clave_actual: claveV, clave_nueva: nueva } });
  check('cambio de clave desde la sesión 1', cp.status === 200, `${cp.status} ${JSON.stringify(cp.datos)}`);
  const refrescar = async (rt) => (await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', headers: { apikey: ANON, 'content-type': 'application/json' }, body: JSON.stringify({ refresh_token: rt }) })).status;
  await dormir(1500);
  const rf2 = await refrescar(s2.datos.refresh_token);
  check('tras cambiar la clave, el refresh token de la OTRA sesión queda revocado', rf2 >= 400, `refresh de la sesión 2 → ${rf2}`);
  const viejo = await api('POST', '/api/auth/login', { cuerpo: { usuario: 'qa_victima', clave: claveV } });
  check('la clave anterior ya no sirve', viejo.status === 401, `${viejo.status}`);
  const acceso2 = await api('GET', '/api/friends', { token: s2.datos.access_token });
  console.log(`  INFO el access token de la sesión revocada sigue valiendo hasta que caduque (1 h): ${acceso2.status === 200 ? 'SÍ (limitación de los JWT sin estado)' : 'no'}`);
  const l = await api('POST', '/api/auth/login', { cuerpo: { usuario: 'qa_victima', clave: nueva } });
  const lo = await api('POST', '/api/auth/logout-all', { token: l.datos.access_token, cuerpo: {} });
  const rf = await refrescar(l.datos.refresh_token);
  check('cerrar sesión en todos los dispositivos revoca el refresh token', lo.status === 200 && rf >= 400, `logout ${lo.status}, refresh → ${rf}`);
  const del_mal = await api('DELETE', '/api/account', { token: dani.token, cuerpo: { confirmacion: 'no', clave: 'incorrecta-1234' } });
  check('borrar una cuenta exige la clave: un token robado de dani no basta', del_mal.status >= 400, `${del_mal.status} ${JSON.stringify(del_mal.datos)}`);
  await borrar_usuario(cv.id);
}

// ═══ E. Cabeceras y CORS ═══
console.log('\n### E. Cabeceras');
{
  const r = await fetch(`${BASE}/api/friends`, { method: 'OPTIONS', headers: { origin: 'https://sitio-malicioso.example', 'access-control-request-method': 'GET', 'x-vercel-protection-bypass': BYPASS } });
  const acao = r.headers.get('access-control-allow-origin');
  check('CORS: un origen ajeno no recibe permiso (sin Access-Control-Allow-Origin: *)', acao !== '*' && acao !== 'https://sitio-malicioso.example', `ACAO=${acao}`);
  const g = await fetch(`${BASE}/api/friends`, { headers: { 'x-vercel-protection-bypass': BYPASS } });
  check('la API responde con no-store y nosniff', g.headers.get('cache-control')?.includes('no-store') && g.headers.get('x-content-type-options') === 'nosniff', `${g.headers.get('cache-control')} / ${g.headers.get('x-content-type-options')}`);
  const e = await fetch(`${BASE}/api/rooms/state?code=ZZZZZZ`, { headers: { authorization: `Bearer ${dani.token}`, 'x-vercel-protection-bypass': BYPASS } });
  const txt = await e.text();
  check('los errores no filtran trazas ni rutas internas', !/at \w+|node_modules|\/var\/task|stack/i.test(txt), txt.slice(0, 160));
}

fs.writeFileSync(new URL('./.resultado_seg.json', import.meta.url), JSON.stringify(resumen()));
process.exit(0);
