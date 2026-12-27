import fs from 'node:fs';
import { api } from './lib.mjs';
const f = new URL('./.estado.json', import.meta.url);
const est = JSON.parse(fs.readFileSync(f, 'utf8'));
for (const [u, d] of Object.entries(est.usuarios)) { const r = await api('POST', '/api/auth/login', { cuerpo: { usuario: u, clave: d.clave } }); if (r.status !== 200) { console.log('FALLÓ login', u, r.status); process.exit(1); } d.token = r.datos.access_token; d.refresh = r.datos.refresh_token; }
fs.writeFileSync(f, JSON.stringify(est));
console.log('sesiones renovadas:', Object.keys(est.usuarios).join(', '));
