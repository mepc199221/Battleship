import { fail, ok, type result } from '../errors.js';

export const min_interval_ms = 1_000;
export const window_ms = 60_000;
export const max_per_window = 20;

/**
 * Límite por jugador y sala: 1 mensaje por segundo y 20 por minuto.
 * `recent` son las marcas de tiempo (ms) de los mensajes ya aceptados del jugador en la sala.
 * Devuelve `rate_limited` con los segundos de espera (entero ≥ 1), o ok.
 */
export function check_rate_limit(recent: readonly number[], now: number): result<true> {
  let wait_ms = 0;
  const last = recent.reduce((max, t) => Math.max(max, t), -Infinity);
  if (recent.length > 0 && now - last < min_interval_ms) wait_ms = min_interval_ms - (now - last);

  const in_window = recent.filter((t) => t > now - window_ms).sort((a, b) => a - b);
  if (in_window.length >= max_per_window) {
    // Se libera cuando el mensaje que ocupa el hueco 20 (contando desde el final) sale de la ventana.
    const blocking = in_window[in_window.length - max_per_window];
    wait_ms = Math.max(wait_ms, blocking + window_ms - now);
  }
  if (wait_ms <= 0) return ok(true);
  return fail('rate_limited', { retry_after_s: Math.max(1, Math.ceil(wait_ms / 1000)) });
}
