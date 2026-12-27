// Validación en la URL de PRODUCCIÓN (QA_BASE_URL): una partida completa entre dos usuarios con oráculo + cotejo con la base de datos.
import fs from 'node:fs';
import { check, resumen, sql, api } from './lib.mjs';
import { estado, Jugador, jugar, preparar_sala, verificar_vistas } from './juego.mjs';

const est = estado();
const ana = new Jugador('ana', est.usuarios.qa_ana), beto = new Jugador('beto', est.usuarios.qa_beto);
console.log('### PRODUCCIÓN: partida completa entre ana y beto');
const s = await preparar_sala(ana, beto, { nombre: 'PROD' });
const p = await jugar(ana, beto, s, { nombre: 'PROD' });
check('PROD la partida termina con ganador', Boolean(p.ganador));
await verificar_vistas(ana, beto, s, p.registro, { nombre: 'PROD' });
const [sala] = await sql(`select status,winner_id,end_reason,shot_count from public.rooms where code='${s.code}'`);
const [{ n }] = await sql(`select count(*)::int n from public.room_shots where room_id=(select id from public.rooms where code='${s.code}')`);
const [res] = await sql(`select count(*)::int n from public.match_results where room_id=(select id from public.rooms where code='${s.code}')`);
check('PROD sala cerrada con ganador y motivo «victory»', sala.status === 'finished' && sala.winner_id === p.ganador && sala.end_reason === 'victory', JSON.stringify(sala));
check('PROD filas de disparos = disparos jugados = contador de la sala', n === p.registro.length && n === sala.shot_count, `filas=${n} jugados=${p.registro.length} sala=${sala.shot_count}`);
check('PROD resultado guardado en match_results', res.n >= 1, String(res.n));
const web = await api('GET', '/', {});
console.log('base:', process.env.QA_BASE_URL);
fs.writeFileSync(new URL('./.resultado_prod.json', import.meta.url), JSON.stringify(resumen()));
process.exit(0);
