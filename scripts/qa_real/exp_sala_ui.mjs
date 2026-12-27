import fs from 'node:fs';
import { sql } from './lib.mjs';
const [s] = JSON.parse(fs.readFileSync(new URL('./.salas_ui.json', import.meta.url), 'utf8'));
console.log('sala', s.code);
console.log(JSON.stringify(await sql(`select status,winner_id,end_reason,shot_count,turn_player_id from public.rooms where code='${s.code}'`)));
const r = await sql(`select n,shooter_id,cell,result,extract(epoch from (created_at - lag(created_at) over (order by n)))::int as dt from public.room_shots where room_id=(select id from public.rooms where code='${s.code}') order by n`);
console.log(r.map((x) => `${x.n}:${x.shooter_id.slice(0,4)}:${x.cell}:${x.result}:+${x.dt}s`).join('  '));
