/**
 * Errores estables del contrato (`{ error: { code, message } }`), compartidos por salas, chat y ranking.
 * Los códigos son parte del contrato: no se renombran sin actualizar `docs/online/CONTRATOS.md`.
 */
export const error_messages = {
  // Autenticación
  unauthenticated: 'Necesitas iniciar sesión.',
  // Salas
  room_not_found: 'La sala no existe.',
  room_full: 'La sala ya está completa.',
  room_closed: 'La sala ya está cerrada.',
  cannot_join_own_room: 'No puedes unirte a tu propia sala.',
  not_invited: 'Esta sala es solo para el jugador invitado.',
  not_in_room: 'No participas en esta sala.',
  wrong_phase: 'Esa acción no está disponible en la fase actual de la sala.',
  already_ready: 'Tu flota ya está lista y no se puede cambiar.',
  invalid_fleet: 'La flota no cumple las reglas.',
  not_your_turn: 'No es tu turno.',
  cell_already_shot: 'Ya disparaste a esa casilla.',
  invalid_cell: 'La casilla no es válida (usa A1–J10).',
  game_not_over: 'La partida aún no terminó.',
  not_friends: 'Solo puedes retar a amigos.',
  // Salas «artefactos» (Fase 3)
  items_not_allowed: 'Esta sala es clásica: no admite artículos.',
  invalid_request: 'La petición no es válida.',
  // Chat
  message_empty: 'El mensaje está vacío.',
  message_too_long: 'El mensaje supera los 280 caracteres.',
  rate_limited: 'Estás enviando mensajes demasiado rápido.',
  cannot_report_self: 'No puedes reportar tu propio mensaje.',
  message_not_found: 'El mensaje no existe en esta sala.',
  invalid_reason: 'Indica un motivo (1–200 caracteres).',
  // Ranking e historial
  not_in_match: 'No participaste en esa partida.',
  invalid_cursor: 'El cursor de paginación no es válido.',
} as const;

export type error_code = keyof typeof error_messages;

export interface api_error {
  code: error_code;
  message: string;
  /** Solo en `rate_limited`: segundos que hay que esperar. */
  retry_after_s?: number;
}

export function make_error(code: error_code, extra: { retry_after_s?: number } = {}): api_error {
  return { code, message: error_messages[code], ...extra };
}

export type result<T> = { ok: true; value: T } | { ok: false; error: api_error };

export const ok = <T>(value: T): result<T> => ({ ok: true, value });
export const fail = <T = never>(code: error_code, extra: { retry_after_s?: number } = {}): result<T> => ({
  ok: false,
  error: make_error(code, extra),
});
