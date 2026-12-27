import type { rng } from '../../../src/engine/rng';

/** Sin 0/O, 1/I/L para que el código se dicte o copie sin confusión. */
export const room_code_alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const room_code_length = 6;

export function normalize_room_code(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toUpperCase() : '';
}

export function is_valid_room_code(raw: unknown): boolean {
  const code = normalize_room_code(raw);
  return code.length === room_code_length && [...code].every((ch) => room_code_alphabet.includes(ch));
}

/**
 * Genera un código único. `exists` consulta si el código ya está en uso (la restricción
 * UNIQUE de la base de datos sigue siendo la garantía final). Lanza si no encuentra uno libre.
 */
export function generate_room_code(rng: rng, exists: (code: string) => boolean = () => false, max_attempts = 50): string {
  for (let attempt = 0; attempt < max_attempts; attempt++) {
    let code = '';
    for (let i = 0; i < room_code_length; i++) code += room_code_alphabet[rng.next_int(room_code_alphabet.length)];
    if (!exists(code)) return code;
  }
  throw new Error('No fue posible generar un código de sala único');
}
