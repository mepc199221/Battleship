import { fail, ok, type result } from '../errors.js';

export const max_message_length = 280;

/** Quita caracteres de control (salvo salto de línea) y de dirección de texto, que sirven para falsear lo que se ve. */
export function strip_unsafe_chars(text: string): string {
  return text.replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '');
}

/** Escapa HTML para cualquier contexto que no sea React (React ya escapa por sí mismo). */
export function escape_html(text: string): string {
  return text.replace(/[&<>"'`]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' })[ch]!);
}

/** Longitud en caracteres visibles básicos (un emoji cuenta como 1). */
export const text_length = (text: string): number => [...text].length;

/** Recorta espacios, exige 1–280 caracteres. El texto se conserva como texto plano (sin HTML interpretado). */
export function validate_message_body(raw: unknown): result<string> {
  if (typeof raw !== 'string') return fail('message_empty');
  const body = strip_unsafe_chars(raw).trim();
  if (body.length === 0) return fail('message_empty');
  if (text_length(body) > max_message_length) return fail('message_too_long');
  return ok(body);
}
