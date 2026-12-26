// Repetición de G3 (reconexión) y G5 (timeout de turno) con oráculo continuo entre las dos partes + prueba de límite de ritmo del chat.
import fs from 'node:fs';
import { check, dormir, resumen } from './lib.mjs';
import { estado, Jugador, jugar, preparar_sala, verificar_vistas } from './juego.mjs';

const est = estado();
const ana = new Jugador('ana', est.usuarios.qa_ana), beto = new Jugador('beto', est.usuarios.qa_beto);
const salas = fs.existsSync(new URL('./.salas_2.json', import.meta.url)) ? JSON.parse(fs.readFileSync(new URL('./.salas_2.json', import.meta.url), 'utf8')) : [];
const guardar = (o) => { salas.push(o); fs.writeFileSync(new URL('./.salas_2.json', import.meta.url), JSON.stringify(salas)); };

// ── G3: reconexión
console.log('\n### G3 reconexión (repetición)');
{
  const s = await preparar_sala(beto, ana, { nombre: 'G3' });
  const p1 = await jugar(beto, ana, s, { nombre: 'G3 (parte 1)', hasta: 8 });
  // límite de ritmo del chat (20 mensajes por minuto)
  let limitado = null;
  for (let i = 0; i < 30 && !limitado; i++) { const r = await ana.api('POST', '/api/rooms/chat', { code: s.code, body: `ráfaga ${i}` }); if (r.status === 429) limitado = { n: i + 1, ...r }; }
  check('G3 chat: la ráfaga recibe 429 con retry_after_s tras ~20 mensajes', limitado && limitado.datos.error?.retry_after_s > 0 && limitado.n >= 15 && limitado.n <= 25, JSON.stringify(limitado?.datos) + ` n=${limitado?.n}`);
  const desde = Date.now();
  for (let i = 0; i < 5; i++) { await ana.api('POST', '/api/rooms/heartbeat', { code: s.code }); await dormir(10000); }
  const v = await ana.estado_sala(s.code);
  check('G3 ana ve «rival desconectado» con cuenta atrás de abandono', v.datos.opponent_disconnected === true && v.datos.opponent_abandon_in_s > 0, `${v.datos.opponent_disconnected} ${v.datos.opponent_abandon_in_s}`);
  check('G3 la sala sigue en batalla', v.datos.status === 'battle', v.datos.status);
  const vb = await beto.estado_sala(s.code);
  check('G3 beto, al volver, recupera la partida con el mismo estado', vb.status === 200 && vb.datos.status === 'battle' && vb.datos.shot_count === 8, `${vb.status} ${vb.datos.status} ${vb.datos.shot_count}`);
  await beto.api('POST', '/api/rooms/heartbeat', { code: s.code });
  const v2 = await ana.estado_sala(s.code);
  check('G3 tras el latido de beto, ana ya no lo ve desconectado', v2.datos.opponent_disconnected === false);
  const resto = await jugar(beto, ana, { ...s, turno: v2.datos.turn_player_id }, { nombre: 'G3 (parte 2)', memoria: p1.memoria });
  check('G3 la partida termina con ganador tras la reconexión', Boolean(resto.ganador));
  await verificar_vistas(beto, ana, s, [...p1.registro, ...resto.registro], { nombre: 'G3' });
  guardar({ nombre: 'G3', code: s.code, flotas: s.flotas, registro: [...p1.registro, ...resto.registro], ganador: resto.ganador, fin: 'victory', ids: [beto.id, ana.id], nota: 'reconexión tras ~50 s; repetición' });
}

// ── G5: timeout de turno
console.log('\n### G5 timeout de turno (repetición)');
{
  const s = await preparar_sala(ana, beto, { nombre: 'G5' });
  const p1 = await jugar(ana, beto, s, { nombre: 'G5 (parte 1)', hasta: 4 });
  const v0 = await ana.estado_sala(s.code);
  const en_turno = v0.datos.turn_player_id;
  const otro = en_turno === ana.id ? beto : ana, inactivo = en_turno === ana.id ? ana : beto;
  console.log(`  turno de ${inactivo.nombre}; espero 47 s sin disparar…`);
  for (let i = 0; i < 5; i++) { await Promise.all([ana, beto].map((p) => p.api('POST', '/api/rooms/heartbeat', { code: s.code }))); await dormir(9500); }
  const t = await otro.api('POST', '/api/rooms/tick', { code: s.code });
  const v1 = await otro.estado_sala(s.code);
  check('G5 vencido el plazo, el turno pasa al otro jugador', v1.datos.turn_player_id === otro.id && v1.datos.status === 'battle', `tick ${t.status}`);
  const tarde = await inactivo.api('POST', '/api/rooms/shoot', { code: s.code, cell: 'A1' });
  check('G5 quien perdió el turno no puede disparar (not_your_turn)', tarde.status === 409 && tarde.datos.error?.code === 'not_your_turn', `${tarde.status} ${JSON.stringify(tarde.datos)}`);
  const resto = await jugar(ana, beto, { ...s, turno: otro.id }, { nombre: 'G5 (parte 2)', memoria: p1.memoria });
  check('G5 la partida termina con ganador tras el timeout', Boolean(resto.ganador));
  await verificar_vistas(ana, beto, s, [...p1.registro, ...resto.registro], { nombre: 'G5' });
  guardar({ nombre: 'G5', code: s.code, flotas: s.flotas, registro: [...p1.registro, ...resto.registro], ganador: resto.ganador, fin: 'victory', ids: [ana.id, beto.id], nota: 'timeout de turno en el disparo 5; repetición' });
}
fs.writeFileSync(new URL('./.resultado_2b.json', import.meta.url), JSON.stringify(resumen()));
process.exit(0);
