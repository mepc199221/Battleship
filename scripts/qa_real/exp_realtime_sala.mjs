// Diagnóstico: ¿llegan los eventos del canal privado room:<code> a los jugadores y con qué retraso? (QA; usuarios desechables)
import { createClient } from '@supabase/supabase-js';
import { ANON, SUPABASE_URL, api, borrar_usuario, clave_aleatoria, crear_usuario, dormir, flota_aleatoria } from './lib.mjs';

const sfx = Math.random().toString(36).slice(2, 5);
const U = { a: { n: `qr_a${sfx}` }, b: { n: `qr_b${sfx}` } };
try {
  for (const k of ['a', 'b']) {
    U[k].clave = clave_aleatoria();
    U[k].id = (await crear_usuario(U[k].n, U[k].clave)).id;
    const l = await api('POST', '/api/auth/login', { cuerpo: { usuario: U[k].n, clave: U[k].clave } });
    U[k].token = l.datos.access_token;
  }
  const sala = await api('POST', '/api/rooms', { token: U.a.token, cuerpo: {} });
  const code = sala.datos.code;
  console.log('sala', code);
  const recibidos = { a: [], b: [] };
  const estados = {};
  const suscribir = async (k) => {
    const c = createClient(SUPABASE_URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
    await c.realtime.setAuth(U[k].token);
    U[k].cli = c;
    await new Promise((resolve) => {
      const ch = c.channel(`room:${code}`, { config: { private: true } });
      ch.on('broadcast', { event: '*' }, (m) => recibidos[k].push({ t: Date.now(), ev: m.event }));
      ch.subscribe((s, err) => { estados[k] = s + (err ? ' ' + err.message : ''); if (['SUBSCRIBED', 'CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(s)) resolve(); });
      setTimeout(resolve, 10000);
    });
  };
  await suscribir('a');
  const j = await api('POST', '/api/rooms/join', { token: U.b.token, cuerpo: { code } });
  await suscribir('b');
  console.log('unirse', j.status, '| estado del canal', JSON.stringify(estados));
  const fa = flota_aleatoria(), fb = flota_aleatoria();
  await api('POST', '/api/rooms/ready', { token: U.a.token, cuerpo: { code, ships: fa } });
  const rb = await api('POST', '/api/rooms/ready', { token: U.b.token, cuerpo: { code, ships: fb } });
  await dormir(1500);
  let turno = rb.datos.turn_player_id === U.a.id ? 'a' : 'b';
  const celdas = { a: ['A1', 'B1', 'C1', 'D1', 'E1', 'F1'], b: ['A2', 'B2', 'C2', 'D2', 'E2', 'F2'] };
  const lat = { 'a→b': [], 'b→a': [], http: [] };
  for (let i = 0; i < 6; i++) {
    const otro = turno === 'a' ? 'b' : 'a';
    const antes = recibidos[otro].length;
    const t0 = Date.now();
    const r = await api('POST', '/api/rooms/shoot', { token: U[turno].token, cuerpo: { code, cell: celdas[turno].shift() } });
    lat.http.push(Date.now() - t0);
    await dormir(2500);
    const ev = recibidos[otro].slice(antes).find((x) => x.ev === 'shot_resolved' || x.ev === 'turn_changed');
    lat[`${turno}→${otro}`].push(ev ? ev.t - t0 : null);
    if (r.status !== 200) { console.log('disparo', r.status, JSON.stringify(r.datos).slice(0, 100)); break; }
    turno = otro;
  }
  console.log('retraso desde que se pide el disparo hasta que el RIVAL recibe el evento (ms):', JSON.stringify(lat));
  console.log('eventos totales recibidos', JSON.stringify({ a: recibidos.a.length, b: recibidos.b.length }));
} catch (e) { console.log('ERROR', String(e).slice(0, 300)); }
finally {
  for (const k of ['a', 'b']) { try { await U[k].cli?.removeAllChannels(); } catch {} if (U[k].id) await borrar_usuario(U[k].id).catch(() => {}); }
  process.exit(0);
}
