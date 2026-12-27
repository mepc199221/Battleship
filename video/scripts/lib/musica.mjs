// Música de fondo sintetizada: marcha militar/radar en La menor a 96 BPM (bajo, pad, caja, bombo, motivo de metales y ping).
import { SR, aplicar_env, banda, buf, eco, env, nota, osc, paso_bajo, rng, ruido, sumar } from './dsp.mjs';

const BPM = 96;
const T_NEGRA = 60 / BPM;
const T_COMPAS = T_NEGRA * 4;
const COMPASES = 16;

/** Devuelve un bucle estéreo [L, R] de 16 compases (~40 s) listo para repetirse. */
export function bucle_musica() {
  const dur = COMPASES * T_COMPAS;
  const L = buf(dur + 3);
  const R = buf(dur + 3);
  const az = rng(77);
  const prog = ['A', 'A', 'F', 'E']; // Am Am F E (E mayor: dominante)
  const raiz = { A: 'A1', F: 'F1', E: 'E1' };
  const acorde = { A: ['A3', 'C4', 'E4'], F: ['A3', 'C4', 'F4'], E: ['G#3', 'B3', 'E4'] };
  const bajo_nota = (c, i) => nota(raiz[c]) * (i % 4 === 3 ? 2 : 1);

  function tono(frec, d, forma, fc, g) {
    const s = osc(d, frec, forma);
    return aplicar_env(paso_bajo(s, fc), (t) => Math.min(1, t / 0.01) * Math.exp(-t * (forma === 'cuadrada' ? 4 : 2.2)) * g);
  }

  for (let c = 0; c < COMPASES; c++) {
    const acc = prog[c % 4];
    const t0 = c * T_COMPAS;
    // bajo en corcheas
    for (let i = 0; i < 8; i++) {
      const f = bajo_nota(acc, i);
      const b = aplicar_env(paso_bajo(osc(T_NEGRA / 2, f, 'sierra'), 380), (t) => Math.min(1, t / 0.005) * Math.exp(-t * 5));
      sumar(L, b, t0 + (i * T_NEGRA) / 2, 0.5);
      sumar(R, b, t0 + (i * T_NEGRA) / 2, 0.5);
    }
    // pad: acorde sostenido, ligeramente desafinado a cada canal
    for (const n of acorde[acc]) {
      const f = nota(n);
      const mk = (det) => aplicar_env(paso_bajo(osc(T_COMPAS + 0.4, f * det, 'sierra'), 1100), (t) => Math.min(1, t / 0.4) * Math.max(0, 1 - Math.max(0, t - T_COMPAS) / 0.4));
      sumar(L, mk(1.003), t0, 0.07);
      sumar(R, mk(0.997), t0, 0.07);
    }
    // bombo en 1 y 3; caja en 2 y 4 con redoble al final de cada cuarto compás
    for (const p of [0, 2]) {
      const k = aplicar_env(osc(0.3, (t) => 45 + 70 * Math.exp(-t * 28)), (t) => Math.exp(-t * 11));
      sumar(L, k, t0 + p * T_NEGRA, 0.75);
      sumar(R, k, t0 + p * T_NEGRA, 0.75);
    }
    const caja = () => aplicar_env(banda(ruido(0.18, az), 1200, 6000), (t) => env(t, 0.055, 0.001));
    for (const p of [1, 3]) {
      const s = caja();
      sumar(L, s, t0 + p * T_NEGRA, 0.55);
      sumar(R, s, t0 + p * T_NEGRA, 0.55);
    }
    const fin_frase = c % 4 === 3;
    for (let i = 0; i < (fin_frase ? 8 : 2); i++) {
      const tt = fin_frase ? 3 * T_NEGRA + 0.5 * T_NEGRA + (i * T_NEGRA * 0.5) / 8 : 2.5 * T_NEGRA + i * 0.25 * T_NEGRA;
      const s = caja();
      sumar(L, s, t0 + tt, fin_frase ? 0.2 + 0.04 * i : 0.2);
      sumar(R, s, t0 + tt, fin_frase ? 0.2 + 0.04 * i : 0.2);
    }
    // charles de radar: tic en cada corchea contraria
    for (let i = 0; i < 4; i++) {
      const h = aplicar_env(banda(ruido(0.05, az), 6000, 12000), (t) => env(t, 0.015, 0.001));
      sumar(L, h, t0 + (i + 0.5) * T_NEGRA, 0.12);
      sumar(R, h, t0 + (i + 0.5) * T_NEGRA, 0.12);
    }
  }

  // motivo de metales (cada 4 compases: pregunta y respuesta), en corcheas; [nota, paso (corchea), duración en corcheas]
  const motivo = [
    ['A4', 0, 3], ['A4', 3, 1], ['C5', 4, 2], ['B4', 6, 2],
    ['A4', 8, 3], ['E4', 11, 1], ['A4', 12, 2], ['G#4', 14, 2],
    ['F4', 16, 3], ['A4', 19, 1], ['C5', 20, 2], ['A4', 22, 2],
    ['E5', 24, 4], ['D5', 28, 1], ['C5', 29, 1], ['B4', 30, 2],
  ];
  for (let rep = 0; rep < COMPASES / 4; rep++) {
    if (rep % 4 === 0) continue; // la primera frase queda solo con ritmo: entra la melodía en la segunda
    for (const [n, paso, d] of motivo) {
      const t = rep * 4 * T_COMPAS + (paso * T_NEGRA) / 2;
      const dd = (d * T_NEGRA) / 2;
      const s = aplicar_env(paso_bajo(osc(dd + 0.1, nota(n), 'sierra'), 1900), (u) => Math.min(1, u / 0.03) * (u > dd ? Math.max(0, 1 - (u - dd) / 0.1) : 1));
      sumar(L, s, t, 0.13);
      sumar(R, s, t, 0.13);
    }
  }
  // ping de radar con eco cada cuatro compases
  for (let c = 0; c < COMPASES; c += 4) {
    const p = aplicar_env(osc(0.7, 1568), (t) => env(t, 0.18, 0.002));
    const e = eco(p, T_NEGRA * 0.75, 0.4, 1.2);
    sumar(L, e, c * T_COMPAS + 3 * T_NEGRA, 0.1);
    sumar(R, e, c * T_COMPAS + 3.5 * T_NEGRA, 0.1);
  }

  // cola cíclica: lo que sobra después del compás 16 se pliega al inicio para que el bucle no tenga costura
  const n = Math.round(dur * SR);
  const cola = (b) => {
    const o = b.slice(0, n);
    for (let i = n; i < b.length; i++) o[i - n] += b[i];
    return o;
  };
  return [cola(L), cola(R)];
}
