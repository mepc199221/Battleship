import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

// Regla del proyecto (docs/seguridad/REGLAS_DATOS_SENSIBLES.md): el código de la aplicación (src/ y api/) no lleva
// identificadores de usuario, correos ni datos de transacciones, y no los escribe en los registros de actividad.
const uuid = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;
const correo = /\b[A-Za-z0-9._%+-]+@(?!(?:types|sentry|supabase|vitejs|electric-sql|fontsource|playwright|capacitor|vercel|remotion)\b)[A-Za-z0-9-]+\.(?:com|net|org|io|co|es|app|dev|interno)\b/i;
const registro_con_dato = /console\.(?:log|info|warn|error|debug)\([^)]*\b(?:user_?id|usuario|email|correo|token|saldo|balance|clave|password)\b/i;

function archivos(): string[] {
  return execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'src', 'api'], { encoding: 'utf8' })
    .split(/\r?\n/)
    .filter((f) => /\.(ts|tsx)$/.test(f) && !/\.d\.ts$/.test(f));
}

test('src/ y api/ no contienen UUID, correos ni registros de actividad con datos de usuario', () => {
  const hallazgos: string[] = [];
  const lista = archivos();
  expect(lista.length).toBeGreaterThan(50);
  for (const f of lista) {
    const lineas = readFileSync(f, 'utf8').split(/\r?\n/);
    lineas.forEach((l, i) => {
      const sin_comentario = l.replace(/\/\/.*$/, '');
      if (uuid.test(sin_comentario)) hallazgos.push(`${f}:${i + 1} identificador (UUID) en el código`);
      if (correo.test(sin_comentario)) hallazgos.push(`${f}:${i + 1} correo en el código`);
      if (registro_con_dato.test(l)) hallazgos.push(`${f}:${i + 1} registro de actividad con dato de usuario`);
    });
  }
  expect(hallazgos).toEqual([]);
});

test('los detectores sí reconocen ejemplos', () => {
  const u = ['123e4567', 'e89b', '12d3', 'a456', '426614174000'].join('-');
  expect(uuid.test(`const id = '${u}'`)).toBe(true);
  expect(correo.test(['mi', 'persona', '@', 'ejemplo', '.com'].join(''))).toBe(true);
  expect(registro_con_dato.test('console.log(`saldo=${x}`)')).toBe(true);
  expect(registro_con_dato.test("console.error('broadcast_fallido')")).toBe(false);
});
