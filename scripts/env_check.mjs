// Falla si falta alguna variable del diseño en .env.example o si trae un valor (posible secreto).
import { readFileSync } from 'node:fs';

const requeridas = [
  'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'VITE_SENTRY_DSN', 'VITE_APP_ENV', 'VITE_TURNSTILE_SITE_KEY',
  'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_JWT_SECRET',
  'SENTRY_DSN', 'SENTRY_AUTH_TOKEN', 'SENTRY_ORG', 'SENTRY_PROJECT', 'TURNSTILE_SECRET_KEY',
  'AUTH_EMAIL_DOMAIN', 'AUTH_IP_SALT',
  'SUPABASE_ACCESS_TOKEN', 'SUPABASE_DB_PASSWORD', 'SUPABASE_PROJECT_REF_QA', 'SUPABASE_PROJECT_REF_PROD',
];

const archivo = new URL('../.env.example', import.meta.url);
const lineas = readFileSync(archivo, 'utf8').split(/\r?\n/);
const definidas = new Map();
lineas.forEach((l, i) => {
  const m = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(l);
  if (m) definidas.set(m[1], { valor: m[2], i });
});

const errores = [];
for (const v of requeridas) {
  const d = definidas.get(v);
  if (!d) errores.push(`Falta ${v} en .env.example`);
  else {
    // cada variable (o su grupo de variables contiguas) debe tener un comentario descriptivo encima
    let j = d.i - 1;
    while (j >= 0 && /^[A-Z][A-Z0-9_]*=/.test(lineas[j])) j--;
    if (j < 0 || !lineas[j].startsWith('#')) errores.push(`${v} no tiene comentario descriptivo`);
  }
}
for (const [v, d] of definidas) if (d.valor.trim() !== '') errores.push(`${v} trae un valor: .env.example no debe llevar valores`);

if (errores.length) {
  console.error(errores.join('\n'));
  process.exit(1);
}
console.log(`.env.example correcto: ${requeridas.length} variables requeridas, sin valores.`);
