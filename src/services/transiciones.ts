import { is_test_mode } from './test_mode';

/**
 * Las transiciones con logo se apagan en modo de prueba (`?test_mode=true`; `&transiciones=on` las enciende para
 * probarlas) y con `?sin_transiciones=1` (gana siempre).
 */
export function transiciones_activas(): boolean {
  try {
    const q = new URLSearchParams(window.location.search);
    if (q.get('sin_transiciones') === '1') return false;
    return is_test_mode() ? q.get('transiciones') === 'on' : true;
  } catch {
    return !is_test_mode();
  }
}
