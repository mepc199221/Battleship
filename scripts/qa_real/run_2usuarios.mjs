// Escenarios con 2 usuarios (ana y beto) contra QA real: G1 reto entre amigos + chat, G3 reconexión, G4 abandono silencioso,
// G5 timeout de turno, G6 revancha. (G2, dos navegadores, está en ui_dos_navegadores.mjs.)
import fs from 'node:fs';
import { api, check, dormir, resumen } from './lib.mjs';
import { estado, Jugador, jugar, preparar_sala, verificar_vistas } from './juego.mjs';

const est = estado();
const ana = new Jugador('ana', est.usuarios.qa_ana), beto = new Jugador('beto', est.usuarios.qa_beto);
const salas = [];
const guardar = (o) => { salas.push(o); fs.writeFileSync(new URL('./.salas_2.json', import.meta.url), JSON.stringify(salas)); };
const t0 = Date.now();
const seg = () => `${Math.round((Date.now() - t0) / 1000)}s`;

// ── Amistad real: solicitud por código, aceptación, ambos se ven
{
  const s = await ana.api('POST', '/api/friends/request', { target: beto.friend_code });
  check('amistad: ana envía solicitud al código de beto', s.status === 200 && s.datos.result === 'sent', `${s.status} ${JSON.stringify(s.datos)}`);
  const lb = await beto.api('GET', '/api/friends');
  const entrante = lb.datos.incoming?.[0];
  check('amistad: beto ve la solicitud entrante de ana', entrante && lb.datos.incoming.length === 1, JSON.stringify(lb.datos).slice(0, 200));
  const rs = await beto.api('POST', '/api/friends/respond', { id: entrante?.id, accept: true });
  check('amistad: beto acepta', rs.status === 200, `${rs.status} ${JSON.stringify(rs.datos)}`);
  const [la, lb2] = await Promise.all([ana.api('GET', '/api/friends'), beto.api('GET', '/api/friends')]);
  check('amistad: cada uno aparece en la lista del otro', la.datos.friends.some((f) => f.user_id === beto.id) && lb2.datos.friends.some((f) => f.user_id === ana.id));
}

// ── G1: reto entre amigos, chat y partida completa
console.log(`\n### G1 reto entre amigos + chat (${seg()})`);
const s1 = await preparar_sala(ana, beto, { reto: true, nombre: 'G1' });
{
  const msgs = [['ana', 'Hola beto, prepárate'], ['beto', '<img src=x onerror=alert(1)> ¿listo?'], ['ana', 'Que gane el mejor']];
  for (const [quien, texto] of msgs) {
    const r = await (quien === 'ana' ? ana : beto).api('POST', '/api/rooms/chat', { code: s1.code, body: texto });
    check(`G1 chat: ${quien} envía mensaje`, r.status === 201 && r.datos.message?.id, `${r.status} ${JSON.stringify(r.datos)}`);
    await dormir(1200);
  }
  const [ca, cb] = await Promise.all([ana.api('GET', `/api/rooms/chat?code=${s1.code}`), beto.api('GET', `/api/rooms/chat?code=${s1.code}`)]);
  check('G1 chat: ambos ven 3 mensajes en el mismo orden', ca.datos.messages?.length === 3 && JSON.stringify(ca.datos.messages.map((m) => m.id)) === JSON.stringify(cb.datos.messages.map((m) => m.id)), `${ca.datos.messages?.length}/${cb.datos.messages?.length}`);
  check('G1 chat: el cuerpo se guarda tal cual (el escape lo hace la interfaz)', ca.datos.messages?.[1]?.body.includes('<img'), ca.datos.messages?.[1]?.body);
  // límite de ritmo
  let limitado = null;
  for (let i = 0; i < 12 && !limitado; i++) { const r = await ana.api('POST', '/api/rooms/chat', { code: s1.code, body: `spam ${i}` }); if (r.status === 429) limitado = r; }
  check('G1 chat: el envío a ráfaga recibe 429 con retry_after_s', limitado && limitado.datos.error?.retry_after_s > 0, JSON.stringify(limitado?.datos));
}
const j1 = await jugar(ana, beto, s1, { nombre: 'G1' });
check('G1 hay ganador', Boolean(j1.ganador), `${j1.registro.length} disparos`);
await verificar_vistas(ana, beto, s1, j1.registro, { nombre: 'G1' });
guardar({ nombre: 'G1', code: s1.code, flotas: s1.flotas, registro: j1.registro, ganador: j1.ganador, fin: 'victory', ids: [ana.id, beto.id] });

// ── G6 (revancha de G1)
console.log(`\n### G6 revancha (${seg()})`);
{
  const ra = await ana.api('POST', '/api/rooms/rematch', { code: s1.code });
  const rb = await beto.api('POST', '/api/rooms/rematch', { code: s1.code });
  check('G6 revancha aceptada por ambos y se crea sala nueva', rb.status === 200 && rb.datos.rematch_code, `${ra.status} ${JSON.stringify(ra.datos)} | ${rb.status} ${JSON.stringify(rb.datos)}`);
  const code = rb.datos.rematch_code;
  if (code) {
    const flotas = {}; const { flota_aleatoria } = await import('./lib.mjs');
    flotas[ana.id] = flota_aleatoria(); flotas[beto.id] = flota_aleatoria();
    const ja = await ana.api('POST', '/api/rooms/join', { code });
    const jb = await beto.api('POST', '/api/rooms/join', { code });
    const ya = await ana.api('POST', '/api/rooms/ready', { code, ships: flotas[ana.id] });
    const yb = await beto.api('POST', '/api/rooms/ready', { code, ships: flotas[beto.id] });
    check('G6 la sala de revancha llega a batalla', yb.datos?.status === 'battle', `${ja.status}/${jb.status} ${ya.status}/${yb.status} ${JSON.stringify(yb.datos)}`);
    const sala = { code, flotas, turno: yb.datos?.turn_player_id };
    const j = await jugar(ana, beto, sala, { nombre: 'G6' });
    check('G6 hay ganador', Boolean(j.ganador));
    await verificar_vistas(ana, beto, sala, j.registro, { nombre: 'G6' });
    guardar({ nombre: 'G6', code, flotas, registro: j.registro, ganador: j.ganador, fin: 'victory', ids: [ana.id, beto.id] });
  }
}

// ── G3: reconexión (beto deja de latir 50 s en plena batalla, luego vuelve)
console.log(`\n### G3 reconexión (${seg()})`);
{
  const s = await preparar_sala(beto, ana, { nombre: 'G3' });
  const p1 = await jugar(beto, ana, s, { nombre: 'G3 (parte 1)', hasta: 8 });
  // Solo ana late durante 50 s; beto desaparece
  for (let i = 0; i < 5; i++) { await ana.api('POST', '/api/rooms/heartbeat', { code: s.code }); await dormir(10000); }
  const v = await ana.estado_sala(s.code);
  check('G3 ana ve «rival desconectado» con cuenta atrás de abandono', v.datos.opponent_disconnected === true && v.datos.opponent_abandon_in_s > 0, `${v.datos.opponent_disconnected} ${v.datos.opponent_abandon_in_s}`);
  check('G3 la sala sigue en batalla (no se abandona antes de tiempo)', v.datos.status === 'battle', v.datos.status);
  const vb = await beto.estado_sala(s.code);
  check('G3 beto, al volver, recupera la partida con el mismo estado', vb.status === 200 && vb.datos.status === 'battle' && vb.datos.shot_count === 8, `${vb.status} ${vb.datos.status} ${vb.datos.shot_count}`);
  await beto.api('POST', '/api/rooms/heartbeat', { code: s.code });
  const v2 = await ana.estado_sala(s.code);
  check('G3 tras el latido de beto, ana ya no lo ve desconectado', v2.datos.opponent_disconnected === false, JSON.stringify(v2.datos.opponent_disconnected));
  // continúa por el turno real
  const turno = v2.datos.turn_player_id;
  const resto = await jugar(beto, ana, { ...s, turno }, { nombre: 'G3 (parte 2)' });
  const registro = [...p1.registro, ...resto.registro.map((x, i) => ({ ...x, n: p1.registro.length + i + 1 }))];
  check('G3 la partida termina con ganador tras la reconexión', Boolean(resto.ganador));
  guardar({ nombre: 'G3', code: s.code, flotas: s.flotas, registro, ganador: resto.ganador, fin: 'victory', ids: [beto.id, ana.id], nota: 'reconexión a los ~50 s' });
}

// ── G5: timeout de turno (45 s)
console.log(`\n### G5 timeout de turno (${seg()})`);
{
  const s = await preparar_sala(ana, beto, { nombre: 'G5' });
  const p1 = await jugar(ana, beto, s, { nombre: 'G5 (parte 1)', hasta: 4 });
  const v0 = await ana.estado_sala(s.code);
  const en_turno = v0.datos.turn_player_id;
  const otro = en_turno === ana.id ? beto : ana;
  const inactivo = en_turno === ana.id ? ana : beto;
  console.log(`  turno de ${inactivo.nombre}; espero 47 s sin disparar…`);
  for (let i = 0; i < 5; i++) { await Promise.all([ana, beto].map((p) => p.api('POST', '/api/rooms/heartbeat', { code: s.code }))); await dormir(9500); }
  const t = await otro.api('POST', '/api/rooms/tick', { code: s.code });
  const v1 = await otro.estado_sala(s.code);
  check('G5 vencido el plazo, el turno pasa al otro jugador', v1.datos.turn_player_id === otro.id && v1.datos.status === 'battle', `tick ${t.status}; turno=${v1.datos.turn_player_id === otro.id ? 'otro' : 'mismo'} ${v1.datos.status}`);
  const tarde = await inactivo.api('POST', '/api/rooms/shoot', { code: s.code, cell: 'A1' });
  check('G5 el jugador que perdió el turno no puede disparar (not_your_turn)', tarde.status === 409 && tarde.datos.error?.code === 'not_your_turn', `${tarde.status} ${JSON.stringify(tarde.datos)}`);
  const resto = await jugar(ana, beto, { ...s, turno: otro.id }, { nombre: 'G5 (parte 2)' });
  // el oráculo de disparadas se reinicia en la parte 2: solo evitamos repetir contra el servidor
  guardar({ nombre: 'G5', code: s.code, flotas: s.flotas, registro: [...p1.registro, ...resto.registro], ganador: resto.ganador, fin: 'victory', ids: [ana.id, beto.id], nota: 'timeout de turno en el disparo 5' });
}

// ── G4: abandono manual en plena batalla (el abandono silencioso por inactividad lo cubre G10 de la fase de 4 usuarios)
console.log(`\n### G4 abandono manual (${seg()})`);
{
  const s = await preparar_sala(beto, ana, { nombre: 'G4' });
  const p1 = await jugar(beto, ana, s, { nombre: 'G4', hasta: 6 });
  const ab = await beto.api('POST', '/api/rooms/abandon', { code: s.code });
  check('G4 beto abandona y la sala queda abandonada', ab.status === 200 && ab.datos.status === 'abandoned', `${ab.status} ${JSON.stringify(ab.datos)}`);
  const v = await ana.estado_sala(s.code);
  check('G4 gana quien no abandonó y el motivo es abandon', v.datos.status === 'abandoned' && v.datos.winner_id === ana.id && v.datos.end_reason === 'abandon', `${v.datos.status} winner=${v.datos.winner_id === ana.id ? 'ana' : v.datos.winner_id} ${v.datos.end_reason}`);
  const sd = await ana.api('POST', '/api/rooms/shoot', { code: s.code, cell: 'J10' });
  check('G4 no se puede disparar en una sala cerrada', sd.status >= 400, `${sd.status}`);
  const dos = await beto.api('POST', '/api/rooms/abandon', { code: s.code });
  console.log(`  INFO abandonar dos veces responde ${dos.status} ${JSON.stringify(dos.datos).slice(0, 80)}`);
  guardar({ nombre: 'G4', code: s.code, flotas: s.flotas, registro: p1.registro, ganador: ana.id, fin: 'abandon', ids: [beto.id, ana.id], estado_final: 'abandoned' });
}

const r = resumen();
fs.writeFileSync(new URL('./.resultado_2.json', import.meta.url), JSON.stringify(r));
process.exit(0);
