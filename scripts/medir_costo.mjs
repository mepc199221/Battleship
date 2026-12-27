// Mide el costo en tokens de construir el juego con los registros reales de Claude Code (campo `usage` de cada respuesta).
// Uso: node scripts/medir_costo.mjs [carpeta_de_registros]   (por defecto ~/.claude/projects/<este proyecto>)
// Incluye la sesión principal y los subagentes. Solo lee los registros; no imprime contenido de las conversaciones.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Tarifas en USD por millón de tokens. Solo se conocen las de claude-sonnet-5-5 (API pública); otros modelos salen sin costo.
const TARIFAS = { 'claude-sonnet-5-5': { entrada: 2, salida: 10, lectura: 0.1, escritura_1h: 4, escritura_5m: 2.5 } };

const raiz = process.argv[2] ?? path.join(os.homedir(), '.claude', 'projects', process.cwd().replace(/[:\\/ ]/g, '-').replace(/-+/g, '-'));
const archivos = [];
(function recorrer(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) recorrer(p);
    else if (e.name.endsWith('.jsonl')) archivos.push(p);
  }
})(raiz);

// Se toma el último registro de cada message.id (en streaming se escribe varias veces).
const porId = new Map();
for (const f of archivos) {
  const esAgente = f.includes(`${path.sep}subagents${path.sep}`);
  for (const linea of fs.readFileSync(f, 'utf8').split('\n')) {
    if (!linea.includes('"usage"')) continue;
    let o;
    try { o = JSON.parse(linea); } catch { continue; }
    const m = o.message;
    if (!m?.usage || !m.id) continue;
    porId.set(m.id, { modelo: m.model ?? 'desconocido', u: m.usage, dia: String(o.timestamp ?? '').slice(0, 10), agente: esAgente });
  }
}

const vacio = () => ({ llamadas: 0, entrada: 0, salida: 0, lectura: 0, e1h: 0, e5m: 0, costo: 0, sin_tarifa: false });
function sumar(a, r) {
  const u = r.u, cc = u.cache_creation ?? {};
  const total = u.cache_creation_input_tokens ?? 0;
  const e1h = cc.ephemeral_1h_input_tokens ?? total, e5m = cc.ephemeral_5m_input_tokens ?? total - e1h;
  a.llamadas++; a.entrada += u.input_tokens ?? 0; a.salida += u.output_tokens ?? 0; a.lectura += u.cache_read_input_tokens ?? 0; a.e1h += e1h; a.e5m += e5m;
  const t = TARIFAS[r.modelo];
  if (!t) { a.sin_tarifa = true; a.sin_tarifa_llamadas = (a.sin_tarifa_llamadas ?? 0) + 1; return; }
  a.costo += ((u.input_tokens ?? 0) * t.entrada + (u.output_tokens ?? 0) * t.salida + (u.cache_read_input_tokens ?? 0) * t.lectura + e1h * t.escritura_1h + e5m * t.escritura_5m) / 1e6;
}
const total = vacio(), porDia = new Map(), porModelo = new Map(), porOrigen = { principal: vacio(), subagentes: vacio() };
for (const r of porId.values()) {
  sumar(total, r);
  sumar(porDia.get(r.dia) ?? porDia.set(r.dia, vacio()).get(r.dia), r);
  sumar(porModelo.get(r.modelo) ?? porModelo.set(r.modelo, vacio()).get(r.modelo), r);
  sumar(r.agente ? porOrigen.subagentes : porOrigen.principal, r);
}
const n = (x) => x.toLocaleString('en-US');
const fila = (k, a) => `| ${k} | ${n(a.llamadas)} | ${n(a.entrada)} | ${n(a.salida)} | ${n(a.e1h + a.e5m)} | ${n(a.lectura)} | ${a.costo === 0 && a.sin_tarifa ? 'n/d' : '$' + a.costo.toFixed(2) + (a.sin_tarifa ? '*' : '')} |`;
console.log(`Registros leídos: ${archivos.length} · respuestas del modelo: ${porId.size}\n`);
console.log('| Concepto | Llamadas | Entrada sin caché | Salida | Escritura de caché | Lectura de caché | Costo (USD) |\n|---|---:|---:|---:|---:|---:|---:|');
console.log(fila('**Total**', total));
for (const [k, a] of Object.entries(porOrigen)) console.log(fila(k, a));
for (const [k, a] of [...porModelo].sort()) console.log(fila(`modelo ${k}`, a));
console.log('\n(*) No incluye las respuestas de modelos sin tarifa conocida (p. ej. claude-haiku-5-5: 5 llamadas, ~28 mil tokens de escritura de caché; céntimos).');
console.log('\nPor día:\n\n| Día | Llamadas | Entrada sin caché | Salida | Escritura de caché | Lectura de caché | Costo (USD) |\n|---|---:|---:|---:|---:|---:|---:|');
for (const [k, a] of [...porDia].sort()) console.log(fila(k || 'sin fecha', a));
