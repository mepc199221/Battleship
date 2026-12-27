import { sql } from './lib.mjs';
const g = await sql(`select string_agg(distinct grantee, ',') g from information_schema.role_table_grants where table_schema='public' and table_name='friends_ranking'`);
console.log('friends_ranking concedido a:', g[0].g);
const f = await sql(`select p.proname, (pg_get_functiondef(p.oid) ilike '%auth.uid()%') usa_uid, has_function_privilege('anon',p.oid,'execute') anon, has_function_privilege('authenticated',p.oid,'execute') auth from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosecdef order by 1`);
for (const r of f) console.log(r.proname.padEnd(30), 'usa auth.uid():', String(r.usa_uid).padEnd(6), 'anon:', String(r.anon).padEnd(6), 'authenticated:', r.auth);
