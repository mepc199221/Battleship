declare global {
  interface Window {
    /** Activa el modo determinista sin query param (útil en pruebas con addInitScript). */
    __BATTLESHIP_TEST_MODE__?: boolean;
    /** En modo de prueba, cada respuesta de voz sintética se registra aquí en lugar de reproducirse. */
    __battleship_spoken__?: string[];
  }
}

/** Modo determinista: `?test_mode=true` o `window.__BATTLESHIP_TEST_MODE__ = true`. */
export function is_test_mode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (new URLSearchParams(window.location.search).get('test_mode') === 'true') return true;
  } catch {
    // ignorar: entorno sin location
  }
  return window.__BATTLESHIP_TEST_MODE__ === true;
}

export const test_mode_seed = 20240601;
export const normal_enemy_delay_ms = 900;
export const test_enemy_delay_ms = 60;

export function get_enemy_delay_ms(): number {
  return is_test_mode() ? test_enemy_delay_ms : normal_enemy_delay_ms;
}

/**
 * La memoria (bitácora + aprendizaje de la IA) se desactiva en modo de prueba para que las
 * partidas sean deterministas. `?test_mode=true&memoria=on` la activa (las pruebas usan page.route).
 */
export function is_memory_enabled(): boolean {
  if (!is_test_mode()) return true;
  try {
    return new URLSearchParams(window.location.search).get('memoria') === 'on';
  } catch {
    return false;
  }
}

/** La música de batalla arranca sola salvo en modo de prueba (`&musica=on` la activa). */
export function is_music_default_on(): boolean {
  if (!is_test_mode()) return true;
  try {
    return new URLSearchParams(window.location.search).get('musica') === 'on';
  } catch {
    return false;
  }
}

/** Las órdenes de voz piden confirmación antes de ejecutarse, salvo en modo de prueba (`&confirmar=on` la activa). */
export function is_voice_confirm_default_on(): boolean {
  if (!is_test_mode()) return true;
  try {
    return new URLSearchParams(window.location.search).get('confirmar') === 'on';
  } catch {
    return false;
  }
}

/** El arsenal se guarda entre partidas salvo en modo de prueba (`&arsenal=on` lo activa). */
export function is_arsenal_enabled(): boolean {
  if (!is_test_mode()) return true;
  try {
    return new URLSearchParams(window.location.search).get('arsenal') === 'on';
  } catch {
    return false;
  }
}

/** La página de inicio se muestra al abrir el juego, salvo en modo de prueba (`&inicio=on` la activa). */
export function is_home_enabled(): boolean {
  if (!is_test_mode()) return true;
  try {
    return new URLSearchParams(window.location.search).get('inicio') === 'on';
  } catch {
    return false;
  }
}
