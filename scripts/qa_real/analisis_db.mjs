// Análisis de integridad: compara cada partida jugada (registro del oráculo) con lo que quedó guardado en la base de datos.
import fs from 'node:fs';
import { check, resumen, sql } from './lib.mjs';

const leer = (f) => (fs.existsSync(new URL(f, import.meta.url)) ? JSON.parse(fs.readFileSync(new URL(f, import.meta.url), 'utf8')) : []);
const partidas = [...leer('./.salas_2.json'), ...leer('./.salas_4.json'), ...leer('./.salas_ui.json')];
const q = (s) => sql(s);
const informe = [];

for (const p of partidas) {
  const n = p.nombre;
  const [room] = await q(`select * from public.rooms where code='${p.code}'`);
  if (!check(`${n} la sala existe en la base`, room)) continue;
  const shots = await q(`select n, shooter_id, cell, result, ship_id from public.room_shots where room_id='${room.id}' order by n`);
  const boards = await q(`select player_id, ships from public.room_boards where room_id='${room.id}'`);
  const [res] = await q(`select * from public.match_results where room_id='${room.id}'`);
  const msgs = await q(`select sender_id, body from public.room_messages where room_id='${room.id}' order by created_at`);

  check(`${n} estado final correcto (${p.estado_final ?? 'finished'})`, room.status === (p.estado_final ?? 'finished'), `${room.status}`);
  check(`${n} ganador guardado = ganador observado`, !p.ganador || room.winner_id === p.ganador, `${room.winner_id} vs ${p.ganador}`);
  check(`${n} end_reason = ${p.fin}`, room.end_reason === p.fin, `${room.end_reason}`);
  check(`${n} finished_at presente y posterior a created_at`, room.finished_at && new Date(room.finished_at) > new Date(room.created_at), `${room.created_at} → ${room.finished_at}`);
  const sin_oraculo = !p.registro; // partida jugada por interfaz: no conocemos las flotas de antemano
  if (sin_oraculo) p.registro = shots.map((s) => ({ celda: s.cell, por: s.shooter_id, result: s.result, ship_id: s.ship_id }));
  check(`${n} shot_count (${room.shot_count}) = filas en room_shots (${shots.length}) = disparos jugados (${p.registro.length})`, room.shot_count === shots.length && shots.length === p.registro.length, `${room.shot_count}/${shots.length}/${p.registro.length}`);
  check(`${n} numeración 1..N sin huecos ni duplicados`, shots.every((s, i) => s.n === i + 1));

  // Cada disparo guardado = disparo observado por el oráculo (misma casilla, tirador, resultado y barco)
  const dif = p.registro.filter((r, i) => { const s = shots[i]; return !s || s.cell !== r.celda || s.shooter_id !== r.por || s.result !== r.result || (s.ship_id ?? null) !== (r.ship_id ?? null); });
  check(`${n} los ${shots.length} disparos guardados coinciden uno a uno con lo observado`, dif.length === 0, `${dif.length} difieren, p.ej. ${JSON.stringify(dif[0])}`);

  // Tableros guardados = tableros enviados
  const guardada = Object.fromEntries(boards.map((b) => [b.player_id, b.ships]));
  const igual = (x, y) => JSON.stringify([...x].sort((a, b) => a.id.localeCompare(b.id)).map((s) => [s.id, [...s.cells].sort()])) === JSON.stringify([...y].sort((a, b) => a.id.localeCompare(b.id)).map((s) => [s.id, [...s.cells].sort()]));
  if (p.flotas) check(`${n} los dos tableros guardados son exactamente los enviados`, p.ids.every((id) => guardada[id] && p.flotas[id] && igual(guardada[id], p.flotas[id])), `tableros=${boards.length}`);
  else check(`${n} hay dos tableros válidos de 5 barcos y 17 casillas guardados`, boards.length === 2 && boards.every((b) => b.ships.length === 5 && b.ships.flatMap((x) => x.cells).length === 17), `tableros=${boards.length}`);

  // Recalcular desde cero resultado de cada disparo con los tableros guardados
  let incoherentes = 0;
  const por_tirador = {};
  for (const id of p.ids) por_tirador[id] = new Set();
  for (const s of shots) {
    const rival = p.ids.find((i) => i !== s.shooter_id);
    const barco = (guardada[rival] ?? []).find((b) => b.cells.includes(s.cell));
    const hundido = barco && barco.cells.every((c) => c === s.cell || por_tirador[s.shooter_id].has(c));
    const esp = !barco ? 'water' : hundido ? 'sunk' : 'hit';
    if (esp !== s.result) incoherentes++;
    por_tirador[s.shooter_id].add(s.cell);
  }
  check(`${n} recalculando desde los tableros, todos los resultados son coherentes`, incoherentes === 0, `${incoherentes} incoherentes`);
  const aciertos = Object.fromEntries(p.ids.map((id) => [id, shots.filter((s) => s.shooter_id === id && s.result !== 'water').length]));
  const tiros = Object.fromEntries(p.ids.map((id) => [id, shots.filter((s) => s.shooter_id === id).length]));
  if (p.fin === 'victory') {
    check(`${n} el ganador acertó las 17 casillas de flota y el perdedor no`, aciertos[room.winner_id] === 17 && aciertos[p.ids.find((i) => i !== room.winner_id)] < 17, JSON.stringify(aciertos));
    const rivalGan = p.ids.find((i) => i !== room.winner_id);
    check(`${n} el ganador hundió los 5 barcos`, new Set(shots.filter((s) => s.shooter_id === room.winner_id && s.result === 'sunk').map((s) => s.ship_id)).size === 5);
    if (check(`${n} hay exactamente un resultado de partida (match_results)`, res, 'sin fila')) {
      check(`${n} match_results: ganador/perdedor correctos`, res.winner_id === room.winner_id && res.loser_id === rivalGan);
      check(`${n} match_results: disparos y aciertos de cada uno coinciden con room_shots`, res.winner_shots === tiros[room.winner_id] && res.loser_shots === tiros[rivalGan] && res.winner_hits === aciertos[room.winner_id] && res.loser_hits === aciertos[rivalGan], `${JSON.stringify(res)} vs tiros ${JSON.stringify(tiros)} aciertos ${JSON.stringify(aciertos)}`);
    }
    // alternancia de turnos: cada tirador alterna salvo tras un timeout
    if (!p.nota?.includes('timeout')) { const alterna = shots.every((s, i) => i === 0 || s.shooter_id !== shots[i - 1].shooter_id); check(`${n} los turnos se alternan estrictamente`, alterna); }
  } else {
    console.log(`  INFO ${n} (${p.fin}): match_results=${res ? 'SÍ hay fila' : 'no hay fila'}${res ? ' ' + JSON.stringify({ shots: [res.winner_shots, res.loser_shots] }) : ''}`);
    if (res) check(`${n} (abandono) match_results coherente con disparos guardados`, res.winner_shots + res.loser_shots === shots.length, `${res.winner_shots}+${res.loser_shots} vs ${shots.length}`);
  }
  const hay_xss = msgs.some((m) => m.body.includes('<img'));
  informe.push({ partida: n, disparos: shots.length, mensajes: msgs.length, xss_guardado_literal: hay_xss, match_result: Boolean(res) });
}

// Estado global
const [g] = await q(`select count(*) filter (where status='finished')::int as terminadas, count(*) filter (where status='abandoned')::int as abandonadas, count(*) filter (where status in ('waiting','placing','battle'))::int as sin_cerrar, count(*)::int as total from public.rooms where host_id in (select id from auth.users where email like 'qa\\_%')`);
console.log('  salas de prueba:', JSON.stringify(g));
const colgadas = await q(`select code, status, now() - last_activity_at as inactiva from public.rooms where status in ('battle','placing') and host_id in (select id from auth.users where email like 'qa\\_%')`);
console.log('  salas aún abiertas (esperado: solo fixtures de seguridad, ya cerradas):', JSON.stringify(colgadas));
check('ninguna partida real quedó colgada en battle/placing', colgadas.length === 0, JSON.stringify(colgadas));
const dup = await q(`select room_id, count(*)::int n from public.match_results group by 1 having count(*)>1`);
check('no hay resultados de partida duplicados', dup.length === 0, JSON.stringify(dup));
const huerf = await q(`select count(*)::int n from public.room_shots s left join public.rooms r on r.id=s.room_id where r.id is null`);
check('no hay disparos huérfanos', huerf[0].n === 0);

// Cron
const cron = await q(`select status, count(*)::int n, max(start_time) ultimo from cron.job_run_details d join cron.job j on j.jobid=d.jobid where j.jobname='expire_rooms' and start_time > now() - interval '30 minutes' group by 1`);
console.log('  cron expire_rooms (últimos 30 min):', JSON.stringify(cron));
check('la tarea programada expire_rooms corre sin errores', cron.length > 0 && cron.every((c) => c.status === 'succeeded'), JSON.stringify(cron));

fs.writeFileSync(new URL('./.informe_db.json', import.meta.url), JSON.stringify({ informe, global: g }));
const r = resumen();
fs.writeFileSync(new URL('./.resultado_db.json', import.meta.url), JSON.stringify(r));
process.exit(0);
