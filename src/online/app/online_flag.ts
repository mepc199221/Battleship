import { is_test_mode } from '../../services/test_mode';

/**
 * Interruptor del modo online. Sin él la aplicación es exactamente el juego local.
 *  - Producción y desarrollo: variable de compilación `VITE_ONLINE=on`.
 *  - Pruebas: `?test_mode=true&online=on` (el parámetro de la URL solo se respeta en modo de prueba).
 */
export function is_online_enabled(): boolean {
  if (import.meta.env.VITE_ONLINE === 'on') return true;
  if (!is_test_mode()) return false;
  try {
    return new URLSearchParams(window.location.search).get('online') === 'on';
  } catch {
    return false;
  }
}

/** Solo en modo de prueba: `&online_api=fetch` usa `fetch` real hacia `/api/*` (las pruebas E2E lo interceptan con un servidor compartido). */
export function is_sim_over_fetch(): boolean {
  if (!is_test_mode()) return false;
  try {
    return new URLSearchParams(window.location.search).get('online_api') === 'fetch';
  } catch {
    return false;
  }
}

/** Solo en modo de prueba: intervalo de sondeo en ms (`&poll=300`). */
export function test_poll_ms(): number | null {
  if (!is_test_mode()) return null;
  const value = Number(new URLSearchParams(window.location.search).get('poll'));
  return Number.isFinite(value) && value >= 100 ? value : null;
}
