// Utilidades de audio: lectura/escritura de WAV PCM 16-bit y bloques básicos de síntesis. Todo es audio generado aquí (sin muestras de terceros).
import { readFileSync, writeFileSync } from 'node:fs';

export const SR = 44100;

/** Generador pseudoaleatorio determinista (mulberry32): el audio sale idéntico en cada ejecución. */
export function rng(semilla = 1) {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const buf = (segundos) => new Float32Array(Math.max(1, Math.round(segundos * SR)));

/** Lee un WAV PCM 16-bit (cualquier frecuencia, mono o estéreo) y lo devuelve en mono a SR (interpolación lineal). */
export function leer_wav(ruta) {
  const d = readFileSync(ruta);
  if (d.toString('ascii', 0, 4) !== 'RIFF' || d.toString('ascii', 8, 12) !== 'WAVE') throw new Error(`No es WAV: ${ruta}`);
  let pos = 12;
  let fmt = null;
  let datos = null;
  while (pos + 8 <= d.length) {
    const id = d.toString('ascii', pos, pos + 4);
    const tam = d.readUInt32LE(pos + 4);
    if (id === 'fmt ') fmt = { formato: d.readUInt16LE(pos + 8), canales: d.readUInt16LE(pos + 10), sr: d.readUInt32LE(pos + 12), bits: d.readUInt16LE(pos + 22) };
    if (id === 'data') datos = d.subarray(pos + 8, Math.min(d.length, pos + 8 + tam));
    pos += 8 + tam + (tam % 2);
  }
  if (!fmt || !datos || fmt.formato !== 1 || fmt.bits !== 16) throw new Error(`WAV no soportado (se espera PCM 16-bit): ${ruta}`);
  const n = Math.floor(datos.length / 2 / fmt.canales);
  const mono = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let c = 0; c < fmt.canales; c++) s += datos.readInt16LE((i * fmt.canales + c) * 2);
    mono[i] = s / fmt.canales / 32768;
  }
  if (fmt.sr === SR) return mono;
  const salida = new Float32Array(Math.round((n * SR) / fmt.sr));
  for (let i = 0; i < salida.length; i++) {
    const x = (i * fmt.sr) / SR;
    const i0 = Math.floor(x);
    const f = x - i0;
    salida[i] = mono[i0] * (1 - f) + (mono[Math.min(n - 1, i0 + 1)] ?? 0) * f;
  }
  return salida;
}

/** Escribe uno o dos canales (Float32 -1..1) como WAV PCM 16-bit a SR. */
export function escribir_wav(ruta, canales) {
  const lista = Array.isArray(canales) ? canales : [canales];
  const n = lista[0].length;
  const c = lista.length;
  const cuerpo = Buffer.alloc(n * c * 2);
  for (let i = 0; i < n; i++)
    for (let k = 0; k < c; k++) cuerpo.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(lista[k][i] * 32767))), (i * c + k) * 2);
  const cab = Buffer.alloc(44);
  cab.write('RIFF', 0);
  cab.writeUInt32LE(36 + cuerpo.length, 4);
  cab.write('WAVEfmt ', 8);
  cab.writeUInt32LE(16, 16);
  cab.writeUInt16LE(1, 20);
  cab.writeUInt16LE(c, 22);
  cab.writeUInt32LE(SR, 24);
  cab.writeUInt32LE(SR * c * 2, 28);
  cab.writeUInt16LE(c * 2, 32);
  cab.writeUInt16LE(16, 34);
  cab.write('data', 36);
  cab.writeUInt32LE(cuerpo.length, 40);
  writeFileSync(ruta, Buffer.concat([cab, cuerpo]));
}

/** Suma `origen` en `destino` a partir de `t` segundos con ganancia `g` (admite tiempos negativos: recorta). */
export function sumar(destino, origen, t, g = 1) {
  const inicio = Math.round(t * SR);
  for (let i = 0; i < origen.length; i++) {
    const j = inicio + i;
    if (j >= 0 && j < destino.length) destino[j] += origen[i] * g;
  }
}

export const pico = (b) => b.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
export function normalizar(b, objetivo = 0.9) {
  const p = pico(b);
  if (p > 0) for (let i = 0; i < b.length; i++) b[i] *= objetivo / p;
  return b;
}

/** Filtro paso bajo de un polo; `fc` puede ser un número o una función del tiempo (s). */
export function paso_bajo(b, fc) {
  const o = new Float32Array(b.length);
  let y = 0;
  for (let i = 0; i < b.length; i++) {
    const f = typeof fc === 'function' ? fc(i / SR) : fc;
    const a = 1 - Math.exp((-2 * Math.PI * Math.max(20, f)) / SR);
    y += a * (b[i] - y);
    o[i] = y;
  }
  return o;
}
export function paso_alto(b, fc) {
  const bajo = paso_bajo(b, fc);
  return b.map((v, i) => v - bajo[i]);
}
export const banda = (b, f1, f2) => paso_bajo(paso_alto(b, f1), f2);

export function ruido(segundos, azar) {
  const o = buf(segundos);
  for (let i = 0; i < o.length; i++) o[i] = azar() * 2 - 1;
  return o;
}

/** Envolvente: ataque lineal corto y caída exponencial con constante `tau` (s). */
export const env = (t, tau, ataque = 0.002) => (t < ataque ? t / ataque : Math.exp(-(t - ataque) / tau));

/** Oscilador con frecuencia fija o función del tiempo; forma: seno, sierra, cuadrada. */
export function osc(segundos, frec, forma = 'seno', fase0 = 0) {
  const o = buf(segundos);
  let fase = fase0;
  for (let i = 0; i < o.length; i++) {
    const f = typeof frec === 'function' ? frec(i / SR) : frec;
    fase += (2 * Math.PI * f) / SR;
    const x = fase % (2 * Math.PI);
    o[i] = forma === 'seno' ? Math.sin(x) : forma === 'sierra' ? x / Math.PI - 1 : x < Math.PI ? 1 : -1;
  }
  return o;
}

export function aplicar_env(b, fn) {
  for (let i = 0; i < b.length; i++) b[i] *= fn(i / SR, i);
  return b;
}

/** Limitador suave (tanh) para que ninguna mezcla sature. */
export function limitar(b, techo = 0.95) {
  for (let i = 0; i < b.length; i++) b[i] = Math.tanh(b[i] / techo) * techo;
  return b;
}

/** Eco sencillo. */
export function eco(b, retardo, realim, extra = 0.6) {
  const d = Math.round(retardo * SR);
  const o = new Float32Array(b.length + Math.round(extra * SR));
  o.set(b);
  for (let i = d; i < o.length; i++) o[i] += o[i - d] * realim;
  return o;
}

export const nota = (nombre) => {
  const base = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
  const m = /^([A-G]#?)(\d)$/.exec(nombre);
  return 440 * Math.pow(2, (base[m[1]] + 12 * (Number(m[2]) + 1) - 69) / 12);
};
