// Revisión de textos (idiomas): paridad es/en (error), claves sin usar y claves usadas que no existen (aviso).
// Uso: node scripts/i18n_check.mjs   ·   Pseudo-localización: abrir la app en desarrollo con `?idioma=pseudo`.
import fs from 'node:fs';
import path from 'node:path';

const leer = (f) => fs.readFileSync(f, 'utf8');
const claves = (f) => [...leer(f).matchAll(/^\s*'([a-z0-9_.]+)':/gm)].map((m) => m[1]);
const es = claves('src/i18n/textos/es.ts');
const en = claves('src/i18n/textos/en.ts');
const faltan_en = es.filter((k) => !en.includes(k));
const sobran_en = en.filter((k) => !es.includes(k));

function archivos(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return d.name === 'textos' ? [] : archivos(p);
    return /\.(ts|tsx)$/.test(d.name) ? [p] : [];
  });
}
const codigo = archivos('src').map(leer).join('\n');
const usadas = new Set([...codigo.matchAll(/'((?:[a-z0-9_]+\.)+[a-z0-9_]+)'/g)].map((m) => m[1]));
const base = (k) => k.replace(/_(one|other)$/, '');
const sin_usar = es.filter((k) => !usadas.has(k) && !usadas.has(base(k)));
const huerfanas = [...usadas].filter((k) => /^(home|menu|app|meta|idioma|moneda|comun)\./.test(k) && !es.includes(k) && !es.includes(`${k}_other`));

console.log(`claves es: ${es.length} · en: ${en.length}`);
if (faltan_en.length) console.log('FALTAN en inglés:', faltan_en.join(', '));
if (sobran_en.length) console.log('SOBRAN en inglés:', sobran_en.join(', '));
if (sin_usar.length) console.log('aviso · claves sin usar:', sin_usar.join(', '));
if (huerfanas.length) console.log('aviso · claves usadas que no existen:', huerfanas.join(', '));
process.exit(faltan_en.length || sobran_en.length ? 1 : 0);
