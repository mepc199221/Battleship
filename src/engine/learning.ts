import type { rng } from './rng';

/**
 * Cuánto pesa lo aprendido frente al azar. Con confianza total (10+ partidas) una celda
 * "caliente" tiene hasta 1 + 8 = 9 veces más probabilidad que una nunca vista.
 */
export const learning_strength = 8;

/** Elige un índice con probabilidad proporcional a su peso. */
export function weighted_index(weights: number[], rng: rng): number {
  const total = weights.reduce((sum, w) => sum + w, 0);
  let threshold = rng.next() * total;
  for (let i = 0; i < weights.length; i++) {
    threshold -= weights[i];
    if (threshold < 0) return i;
  }
  return weights.length - 1;
}
