import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { expect, test } from '@playwright/test';

// Patrones de secretos reales. Los literales de prueba se arman por partes para no coincidir con ellos.
const patrones: Array<[string, RegExp]> = [
  ['JWT (posible clave de Supabase)', /\beyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\b/],
  ['clave secreta de Supabase', /\bsb_secret_[A-Za-z0-9_-]{10,}/],
  ['token de Sentry', /\bsntry[su]_[A-Za-z0-9+/=_-]{20,}/],
  ['DSN de Sentry', /https:\/\/[0-9a-f]{16,}(?::[0-9a-f]+)?@[a-z0-9.-]*sentry\.io\/\d+/],
  ['clave privada', /-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/],
  ['token de GitHub', /\bgh[pousr]_[A-Za-z0-9]{30,}/],
  ['clave de Stripe/Cloudflare Turnstile secreta', /\b(?:sk_live_[A-Za-z0-9]{10,}|0x4[A-Za-z0-9_-]{30,})/],
  ['asignación de secreto con valor', /^(?:SUPABASE_SERVICE_ROLE_KEY|SUPABASE_JWT_SECRET|SENTRY_AUTH_TOKEN|TURNSTILE_SECRET_KEY|SUPABASE_DB_PASSWORD)[ \t]*=[ \t]*\S+/m],
];
const ignorados = [/^package-lock\.json$/, /\.(png|jpg|jpeg|gif|ico|webp|mp3|ogg|wav|glb|woff2?|apk|keystore|jar)$/i, /^tests\/unit\/sin_secretos\.spec\.ts$/];

test('el repositorio no contiene secretos', () => {
  const archivos = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split(/\r?\n/)
    .filter((f) => f && !ignorados.some((r) => r.test(f)));
  expect(archivos.length).toBeGreaterThan(50);
  const hallazgos: string[] = [];
  for (const f of archivos) {
    try {
      if (statSync(f).size > 2_000_000) continue;
    } catch {
      continue; // archivo borrado en el árbol de trabajo
    }
    const texto = readFileSync(f, 'utf8');
    for (const [nombre, re] of patrones) if (re.test(texto)) hallazgos.push(`${f}: ${nombre}`);
  }
  expect(hallazgos).toEqual([]);
});

test('los patrones sí detectan secretos de ejemplo', () => {
  const partes = ['ey', 'JhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9', '.ey', 'Jyb2xlIjoic2VydmljZV9yb2xlIiwiaWF0IjoxfQ', '.abcdefghijklmnopqrstuvwxyz1234'];
  expect(patrones[0][1].test(partes.join(''))).toBe(true);
  expect(patrones[3][1].test(['https://', '0123456789abcdef0123456789abcdef', '@o1.ingest.sentry.io/42'].join(''))).toBe(true);
  expect(patrones[7][1].test(['SENTRY_AUTH', '_TOKEN=abc'].join(''))).toBe(true);
  expect(patrones[7][1].test('SENTRY_AUTH_TOKEN=\n')).toBe(false);
});

test('.env.example solo contiene nombres de variables, sin valores', () => {
  const texto = readFileSync('.env.example', 'utf8');
  for (const l of texto.split(/\r?\n/)) if (/^[A-Z][A-Z0-9_]*=/.test(l)) expect(l, l).toMatch(/=$/);
});
