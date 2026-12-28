// Efectos de sonido sintetizados desde cero (ruido, osciladores y envolventes). Cada función devuelve un Float32Array mono a 44,1 kHz.
import { SR, aplicar_env, banda, buf, eco, env, limitar, nota, normalizar, osc, paso_alto, paso_bajo, rng, ruido, sumar } from './dsp.mjs';

/** Clic de interfaz: tic seco con un tono corto. */
export function clic() {
  const az = rng(11);
  const o = buf(0.09);
  sumar(o, aplicar_env(paso_alto(ruido(0.09, az), 2500), (t) => env(t, 0.008, 0.0005)), 0, 0.5);
  sumar(o, aplicar_env(osc(0.09, 1850), (t) => env(t, 0.02, 0.0005)), 0, 0.45);
  return normalizar(o, 0.7);
}

/** Squelch de radio: chasquido de ruido en banda más un pitido corto (voz por radio). */
export function radio() {
  const az = rng(12);
  const o = buf(0.2);
  sumar(o, aplicar_env(banda(ruido(0.08, az), 900, 3200), (t) => env(t, 0.03, 0.002)), 0, 0.7);
  sumar(o, aplicar_env(osc(0.12, 1250), (t) => env(t, 0.05, 0.003)), 0.07, 0.4);
  return normalizar(o, 0.65);
}

/** Ping de radar: tono puro que cae con eco. */
export function ping() {
  const t = aplicar_env(osc(0.7, (x) => 1568 - 120 * x), (x) => env(x, 0.16, 0.003));
  return normalizar(eco(t, 0.22, 0.32, 0.5), 0.7);
}

/** Whoosh de rótulos: ruido filtrado que sube y baja. */
export function whoosh(dur = 0.55) {
  const az = rng(13);
  const r = ruido(dur, az);
  const barrido = paso_bajo(r, (t) => 250 + 4200 * Math.sin((Math.PI * t) / dur) ** 2);
  const o = aplicar_env(paso_alto(barrido, 180), (t) => Math.sin((Math.PI * t) / dur) ** 1.6);
  return normalizar(o, 0.75);
}

/** Cañonazo: crujido, golpe grave y retumbar. */
export function canon() {
  const az = rng(14);
  const o = buf(1.1);
  sumar(o, aplicar_env(paso_alto(ruido(0.05, az), 1500), (t) => env(t, 0.012, 0.0005)), 0, 0.9);
  sumar(o, aplicar_env(paso_bajo(ruido(0.5, az), 1400), (t) => env(t, 0.13, 0.001)), 0, 1.1);
  sumar(o, aplicar_env(osc(0.9, (t) => 38 + 110 * Math.exp(-t * 14)), (t) => env(t, 0.25, 0.001)), 0, 1.3);
  sumar(o, aplicar_env(paso_bajo(ruido(1, az), 300), (t) => env(t, 0.3, 0.02)), 0.02, 0.45);
  return normalizar(limitar(o, 0.9), 0.9);
}

/** Silbido de proyectil seguido de la salpicadura en el agua. */
export function agua() {
  const az = rng(15);
  const o = buf(1.35);
  const sil = aplicar_env(osc(0.42, (t) => 2900 - 1900 * (t / 0.42) ** 0.7 + 30 * Math.sin(t * 60)), (t) => Math.min(1, t / 0.06) * Math.min(1, (0.42 - t) / 0.05) * 0.5);
  sumar(o, sil, 0, 0.5);
  const sp = buf(0.9);
  sumar(sp, aplicar_env(banda(ruido(0.9, az), 500, 6500), (t) => env(t, 0.16, 0.004)), 0, 1);
  sumar(sp, aplicar_env(paso_bajo(ruido(0.9, az), 500), (t) => env(t, 0.22, 0.01)), 0, 0.8);
  for (let k = 0; k < 7; k++) {
    const t0 = 0.05 + az() * 0.5;
    const f0 = 350 + az() * 500;
    sumar(sp, aplicar_env(osc(0.12, (t) => f0 * (1 + 3 * t)), (t) => env(t, 0.035, 0.002)), t0, 0.28);
  }
  sumar(o, sp, 0.4, 0.95);
  return normalizar(o, 0.8);
}

/** Impacto metálico sobre el casco. */
export function impacto() {
  const az = rng(16);
  const o = buf(0.9);
  sumar(o, aplicar_env(paso_bajo(ruido(0.2, az), 2600), (t) => env(t, 0.05, 0.0008)), 0, 1);
  sumar(o, aplicar_env(osc(0.5, (t) => 48 + 80 * Math.exp(-t * 22)), (t) => env(t, 0.14, 0.001)), 0, 1.2);
  for (const [f, g, tau] of [[523, 0.3, 0.32], [1137, 0.2, 0.22], [1763, 0.14, 0.16], [2631, 0.08, 0.1]]) sumar(o, aplicar_env(osc(0.9, f), (t) => env(t, tau, 0.001)), 0, g);
  return normalizar(limitar(o, 0.9), 0.85);
}

/** Explosión: estallido, retumbar grave y chispazos. */
export function explosion() {
  const az = rng(17);
  const o = buf(1.9);
  sumar(o, aplicar_env(paso_bajo(ruido(1.9, az), (t) => 5200 * Math.exp(-t * 3.2) + 120), (t) => env(t, 0.55, 0.002)), 0, 1.4);
  sumar(o, aplicar_env(osc(1.4, (t) => 28 + 60 * Math.exp(-t * 7)), (t) => env(t, 0.5, 0.002)), 0, 1.5);
  for (let k = 0; k < 24; k++) sumar(o, aplicar_env(paso_alto(ruido(0.03, az), 2500), (t) => env(t, 0.008, 0.0005)), 0.15 + az() * 1.2, 0.18 * (1 - k / 30));
  return normalizar(limitar(o, 0.9), 0.95);
}

/** Hundimiento: gorgoteo descendente con burbujas. */
export function hundimiento() {
  const az = rng(18);
  const o = buf(2.3);
  sumar(o, aplicar_env(osc(2.2, (t) => 190 * Math.exp(-t * 1.1) + 40 + 14 * Math.sin(t * 17)), (t) => env(t, 0.9, 0.05)), 0, 0.5);
  sumar(o, aplicar_env(paso_bajo(ruido(2.3, az), (t) => 800 * Math.exp(-t * 1.2) + 90), (t) => env(t, 0.9, 0.05)), 0, 0.7);
  for (let k = 0; k < 16; k++) {
    const t0 = 0.1 + az() * 1.8;
    const f0 = 220 + az() * 380;
    sumar(o, aplicar_env(osc(0.14, (t) => f0 * (1 + 4 * t)), (t) => env(t, 0.04, 0.003)), t0, 0.28 * Math.exp(-t0 / 1.4));
  }
  return normalizar(o, 0.8);
}

/** Golpe de intro: bombo profundo, barrido metálico ascendente y ping. */
export function golpe_intro() {
  const az = rng(19);
  const o = buf(2.2);
  sumar(o, aplicar_env(osc(1.8, (t) => 32 + 90 * Math.exp(-t * 9)), (t) => env(t, 0.55, 0.002)), 0, 1.5);
  sumar(o, aplicar_env(paso_bajo(ruido(0.5, az), 700), (t) => env(t, 0.12, 0.001)), 0, 1);
  const bar = aplicar_env(paso_alto(paso_bajo(ruido(0.9, az), (t) => 400 + 5000 * t), 300), (t) => Math.sin((Math.PI * Math.min(1, t / 0.9)) / 2) ** 2 * Math.exp(-Math.max(0, t - 0.7) * 12));
  sumar(o, bar, 0.0, 0.5);
  sumar(o, aplicar_env(eco(osc(1, 1318), 0.2, 0.35, 0.4).slice(0, Math.round(1.4 * SR)), (t) => env(t, 0.3, 0.002)), 0.55, 0.35);
  return normalizar(limitar(o, 0.9), 0.95);
}

function metal(frecs, dur, tau, g = 1) {
  const o = buf(dur);
  for (const [f, v] of frecs) sumar(o, aplicar_env(osc(dur, f, 'sierra'), (t) => env(t, tau, 0.012)), 0, v * g);
  return o;
}

/** Fanfarria de victoria: metales (sierra+cuadrada filtradas) con redoble de timbales y platillo. */
export function fanfarria() {
  const az = rng(20);
  const dur = 4.4;
  const o = buf(dur);
  // redoble de timbales
  for (let k = 0; k < 14; k++) sumar(o, aplicar_env(osc(0.3, (t) => 95 + 60 * Math.exp(-t * 18)), (t) => env(t, 0.1, 0.002)), k * 0.055, 0.35);
  function brass(freq, t0, d, g = 0.5) {
    const n = Math.round(d * SR);
    const s = buf(d);
    const a = osc(d, freq, 'sierra');
    const b = osc(d, freq * 1.004, 'cuadrada');
    const c = osc(d, freq * 0.5, 'sierra');
    for (let i = 0; i < n; i++) s[i] = a[i] * 0.5 + b[i] * 0.3 + c[i] * 0.25;
    const f = paso_bajo(s, (t) => 700 + 2200 * Math.min(1, t / 0.08));
    aplicar_env(f, (t) => Math.min(1, t / 0.025) * (t > d - 0.12 ? Math.max(0, (d - t) / 0.12) : 1) * (0.85 + 0.15 * Math.sin(t * 38)));
    sumar(o, f, t0, g);
  }
  const lead = [['G4', 0.5, 0.18], ['C5', 0.68, 0.18], ['E5', 0.86, 0.18], ['G5', 1.04, 0.5], ['E5', 1.58, 0.2], ['G5', 1.8, 2.2]];
  for (const [n, t0, d] of lead) brass(nota(n), t0, d, 0.5);
  for (const [n, t0, d] of [['C4', 1.8, 2.2], ['E4', 1.8, 2.2], ['G4', 1.8, 2.2], ['C5', 1.8, 2.2]]) brass(nota(n), t0, d, 0.3);
  for (const [n, t0, d] of [['C4', 1.04, 0.5], ['E4', 1.04, 0.5]]) brass(nota(n), t0, d, 0.3);
  // platillo
  sumar(o, aplicar_env(paso_alto(ruido(2.6, az), 4500), (t) => env(t, 0.7, 0.002)), 1.8, 0.35);
  sumar(o, aplicar_env(osc(1.8, (t) => 70 + 40 * Math.exp(-t * 8)), (t) => env(t, 0.5, 0.002)), 1.8, 0.7);
  return normalizar(limitar(o, 0.9), 0.9);
}

/** Mensaje de chat que llega: dos notas cortas ascendentes (burbuja). */
export function mensaje() {
  const o = buf(0.32);
  sumar(o, aplicar_env(osc(0.16, nota('E5')), (t) => env(t, 0.09, 0.004)), 0, 0.6);
  sumar(o, aplicar_env(osc(0.2, nota('B5')), (t) => env(t, 0.12, 0.004)), 0.09, 0.55);
  return normalizar(eco(o, 0.12, 0.2, 0.25), 0.6);
}

/** Catálogo con el volumen relativo de cada efecto en la mezcla. */
export function catalogo() {
  return {
    clic: { b: clic(), v: 0.5 },
    mensaje: { b: mensaje(), v: 0.5 },
    radio: { b: radio(), v: 0.42 },
    ping: { b: ping(), v: 0.38 },
    whoosh: { b: whoosh(), v: 0.5 },
    whoosh_corto: { b: whoosh(0.35), v: 0.42 },
    canon: { b: canon(), v: 0.62 },
    agua: { b: agua(), v: 0.5 },
    impacto: { b: impacto(), v: 0.55 },
    explosion: { b: explosion(), v: 0.62 },
    hundimiento: { b: hundimiento(), v: 0.5 },
    golpe_intro: { b: golpe_intro(), v: 0.75 },
    fanfarria: { b: fanfarria(), v: 0.7 },
  };
}
