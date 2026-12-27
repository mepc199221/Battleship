// Preparación común de las frases narradas: recorte de silencios, realce de presencia e igualación de volumen.
import { SR, limitar, paso_alto, paso_bajo } from './dsp.mjs';

export function preparar_voz(b) {
  let i0 = 0;
  let i1 = b.length - 1;
  while (i0 < b.length && Math.abs(b[i0]) < 0.01) i0++;
  while (i1 > i0 && Math.abs(b[i1]) < 0.01) i1--;
  const v = b.slice(Math.max(0, i0 - Math.round(0.03 * SR)), Math.min(b.length, i1 + Math.round(0.08 * SR)));
  const aire = paso_alto(v, 2200);
  const cuerpo = paso_bajo(v, 220);
  for (let i = 0; i < v.length; i++) v[i] = v[i] + 0.35 * aire[i] + 0.25 * cuerpo[i];
  const rms = Math.sqrt(v.reduce((a, x) => a + x * x, 0) / v.length);
  const g = 0.17 / Math.max(rms, 1e-6);
  for (let i = 0; i < v.length; i++) v[i] *= g;
  return limitar(v, 0.8);
}
