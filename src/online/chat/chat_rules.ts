import { chat_max_length } from './types';

export const quick_messages = ['¡Buen disparo!', '¡Buena partida!', '¡Suerte, General!', '¡Casi me hundes!', '¡Revancha!'] as const;
export const emojis = ['😀', '😂', '😎', '😮', '🎯', '💥', '🔥', '⚓', '🚢', '👏'] as const;
export const report_reasons = ['Insultos', 'Spam', 'Acoso', 'Otro'] as const;

export function remaining_chars(text: string): number {
  return chat_max_length - text.length;
}

/** Segundos de espera que indica el servidor en un `rate_limited` («Espere 3 s…»); 1 si no se encuentran. */
export function wait_seconds(message: string): number {
  const found = /(\d+)\s*s/.exec(message);
  return found ? Math.max(1, Number(found[1])) : 1;
}

const mute_key = (code: string) => `bs_chat_mute_${code.toUpperCase()}`;

/** Silencio por sala, solo en este dispositivo (`localStorage`). */
export function is_muted(code: string): boolean {
  try {
    return window.localStorage.getItem(mute_key(code)) === '1';
  } catch {
    return false;
  }
}

export function set_muted(code: string, muted: boolean): void {
  try {
    if (muted) window.localStorage.setItem(mute_key(code), '1');
    else window.localStorage.removeItem(mute_key(code));
  } catch {
    // sin almacenamiento: el silencio dura solo mientras la vista esté abierta
  }
}
