import { max_salvo_stock } from '../engine/power_ups';

/** Ráfagas guardadas entre partidas (localStorage). Las gana el jugador y se llevan a la siguiente partida. */
const storage_key = 'battleship_arsenal';

export function load_arsenal(): number {
  try {
    const raw = window.localStorage.getItem(storage_key);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    const salvo = typeof parsed === 'object' && parsed !== null ? (parsed as { salvo?: unknown }).salvo : 0;
    return typeof salvo === 'number' && Number.isFinite(salvo) ? Math.min(max_salvo_stock, Math.max(0, Math.floor(salvo))) : 0;
  } catch {
    return 0;
  }
}

export function save_arsenal(salvo: number): number {
  const value = Math.min(max_salvo_stock, Math.max(0, Math.floor(salvo)));
  try {
    window.localStorage.setItem(storage_key, JSON.stringify({ salvo: value }));
  } catch {
    // almacenamiento no disponible: el arsenal solo dura esta sesión
  }
  return value;
}
