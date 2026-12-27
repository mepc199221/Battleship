// Escenarios con 4 usuarios: dos partidas SIMULTÁNEAS por ronda (G7+G8, G9+G10), con intentos cruzados entre salas,
// chat en paralelo, abandono manual y ranking entre amigos.
import fs from 'node:fs';
import { check, dormir, resumen } from './lib.mjs';
import { estado, Jugador, jugar, preparar_sala, verificar_vistas } from './juego.mjs';

const est = estado();
const U = Object.fromEntries(['ana', 'beto', 'cata', 'dani'].map((n) => [n, new Jugador(n, est.usuarios[`qa_${n}`])]));
const { ana, beto, cata, dani } = U;
const salas = [];
const guardar = (o) => { salas.push(o); fs.writeFileSync(new URL('./.salas_4.json', import.meta.url), JSON.stringify(salas)); };

async function amigos(x, y) {
  const s = await x.api('POST', '/api/friends/request', { target: y.friend_code });
  const l = await y.api('GET', '/api/friends');
  const id = l.datos.incoming?.find((i) => i.user?.user_id === x.id || true)?.id;
  const r = await y.api('POST', '/api/friends/respond', { id, accept: true });
  check(`amistad ${x.nombre}↔${y.nombre}`, s.status === 200 && r.status === 200, `${s.status} ${r.status} ${JSON.stringify(r.datos)}`);
}
await amigos(ana, cata);
await amigos(beto, dani);

// Amistad ajena no vale para retar: ana no es amiga de dani
{
  const r = await ana.api('POST', '/api/rooms/challenge', { friend_id: dani.id });
  check('retar a alguien que no es amigo se rechaza (not_friends)', r.status === 403 && r.datos.error?.code === 'not_friends', `${r.status} ${JSON.stringify(r.datos)}`);
}

async function partida(A, B, nombre, opciones) {
  const sala = await preparar_sala(A, B, { nombre, reto: opciones.reto });
  return sala;
}

async function chat_paralelo(sala, A, B, nombre) {
  const a = await A.api('POST', '/api/rooms/chat', { code: sala.code, body: `${nombre}: mensaje de ${A.nombre}` });
  await dormir(1100);
  const b = await B.api('POST', '/api/rooms/chat', { code: sala.code, body: `${nombre}: respuesta de ${B.nombre}` });
  check(`${nombre} chat de ambos jugadores`, a.status === 201 && b.status === 201, `${a.status}/${b.status}`);
}

// ── RONDA 1: G7 (ana vs cata, reto entre amigos) y G8 (beto vs dani, por código) a la vez
console.log('\n### RONDA 1 (G7 + G8 simultáneas)');
const [s7, s8] = await Promise.all([partida(ana, cata, 'G7', { reto: true }), partida(beto, dani, 'G8', { reto: true })]);
await Promise.all([chat_paralelo(s7, ana, cata, 'G7'), chat_paralelo(s8, beto, dani, 'G8')]);
// intrusos cruzados mientras ambas partidas están en curso (se ejecutan antes de disparar y durante)
const intrusiones = async () => {
  const r1 = await dani.api('POST', '/api/rooms/shoot', { code: s7.code, cell: 'A1' });
  const r2 = await dani.estado_sala(s7.code);
  const r3 = await cata.api('POST', '/api/rooms/chat', { code: s8.code, body: 'cuelo un mensaje' });
  const r4 = await cata.api('GET', `/api/rooms/chat?code=${s8.code}`);
  const r5 = await dani.api('POST', '/api/rooms/join', { code: s7.code });
  const r6 = await beto.api('POST', '/api/rooms/abandon', { code: s7.code });
  check('G7/G8 un ajeno no puede disparar en otra sala', r1.status >= 400 && !r1.datos.result, `${r1.status} ${JSON.stringify(r1.datos)}`);
  check('G7/G8 un ajeno no recibe ningún dato del estado de otra sala', r2.status >= 400 && !r2.datos.own_fleet && !r2.datos.shots_fired, `${r2.status} ${JSON.stringify(r2.datos).slice(0, 100)}`);
  check('G7/G8 un ajeno no puede escribir ni leer el chat de otra sala', r3.status === 403 && r4.status === 403, `${r3.status}/${r4.status}`);
  check('G7/G8 no se puede entrar a una sala ya llena', r5.status >= 400, `${r5.status} ${JSON.stringify(r5.datos)}`);
  check('G7/G8 un ajeno no puede abandonar la sala de otros', r6.status >= 400, `${r6.status} ${JSON.stringify(r6.datos)}`);
};
const [j7, j8] = await Promise.all([jugar(ana, cata, s7, { nombre: 'G7' }), jugar(beto, dani, s8, { nombre: 'G8' }), intrusiones()].map((p, i) => p)).then((x) => [x[0], x[1]]);
check('G7 y G8 terminan con ganador', Boolean(j7.ganador) && Boolean(j8.ganador), `${j7.ganador}/${j8.ganador}`);
await verificar_vistas(ana, cata, s7, j7.registro, { nombre: 'G7' });
await verificar_vistas(beto, dani, s8, j8.registro, { nombre: 'G8' });
guardar({ nombre: 'G7', code: s7.code, flotas: s7.flotas, registro: j7.registro, ganador: j7.ganador, fin: 'victory', ids: [ana.id, cata.id] });
guardar({ nombre: 'G8', code: s8.code, flotas: s8.flotas, registro: j8.registro, ganador: j8.ganador, fin: 'victory', ids: [beto.id, dani.id] });

// ── RONDA 2: G9 (ana vs dani) completa y G10 (beto vs cata) con abandono manual a mitad
console.log('\n### RONDA 2 (G9 + G10 simultáneas)');
const [s9, s10] = await Promise.all([partida(ana, dani, 'G9', {}), partida(beto, cata, 'G10', {})]);
const jugar10 = async () => ({ j: await jugar(beto, cata, s10, { nombre: 'G10', hasta: 14 }), ab: await beto.api('POST', '/api/rooms/abandon', { code: s10.code }) });
const [j9, g10] = await Promise.all([jugar(ana, dani, s9, { nombre: 'G9' }), jugar10()]);
const j10 = g10.j, abandono = g10.ab;
check('G10 abandono manual aceptado', abandono.status === 200 && abandono.datos.status === 'abandoned', `${abandono.status} ${JSON.stringify(abandono.datos)}`);
const v10 = await cata.estado_sala(s10.code);
check('G10 gana quien no abandonó y el motivo es abandon', v10.datos.winner_id === cata.id && v10.datos.end_reason === 'abandon', `${v10.datos.winner_id === cata.id} ${v10.datos.end_reason}`);
check('G9 termina con ganador mientras G10 se abandonaba', Boolean(j9.ganador));
await verificar_vistas(ana, dani, s9, j9.registro, { nombre: 'G9' });
guardar({ nombre: 'G9', code: s9.code, flotas: s9.flotas, registro: j9.registro, ganador: j9.ganador, fin: 'victory', ids: [ana.id, dani.id] });
guardar({ nombre: 'G10', code: s10.code, flotas: s10.flotas, registro: j10.registro, ganador: cata.id, fin: 'abandon', ids: [beto.id, cata.id], estado_final: 'abandoned' });

// ── Ranking entre amigos (solo se ve a uno mismo y a sus amigos aceptados)
{
  const rk = await ana.api('GET', '/api/ranking');
  const ids = (rk.datos.rows ?? []).map((x) => x.user_id);
  check('ranking de ana incluye a ana y a su amiga cata, y NO a beto ni a dani (no son sus amigos)', ids.includes(ana.id) && ids.includes(cata.id) && !ids.includes(beto.id) && !ids.includes(dani.id), JSON.stringify(rk.datos).slice(0, 300));
}
fs.writeFileSync(new URL('./.resultado_4.json', import.meta.url), JSON.stringify(resumen()));
process.exit(0);
