import { api_error } from '../http';

/** Mensajes en español para los códigos de error estables del contrato (y los que añade la sala). */
const messages: Record<string, string> = {
  room_not_found: 'No existe ninguna sala con ese código.',
  room_full: 'La sala ya tiene dos jugadores.',
  cannot_join_own_room: 'Esa sala es suya: comparta el enlace con su rival.',
  not_in_room: 'No participa en esta sala.',
  not_your_turn: 'No es su turno.',
  cell_already_shot: 'Ya disparó a esa casilla: elija otra.',
  invalid_cell: 'Casilla no válida.',
  invalid_fleet: 'La flota no es válida: revise que estén los cinco buques sin solaparse.',
  wrong_phase: 'Esa acción no está disponible en esta fase de la sala.',
  already_ready: 'Su flota ya está confirmada.',
  not_in_battle: 'La batalla aún no ha comenzado o ya terminó.',
  unauthenticated: 'Su sesión caducó: vuelva a entrar.',
  unauthorized: 'Su sesión caducó: vuelva a entrar.', // antiguo; el backend real emite `unauthenticated`
  room_closed: 'Esa sala ya está cerrada.',
  items_not_allowed: 'Esta sala es clásica: no admite artículos.',
  not_owned: 'No tiene ese artículo.',
  not_invited: 'Esta sala es solo para el jugador invitado.',
  game_not_over: 'La partida aún no terminó.',
  not_friends: 'Solo puede retar a sus amigos aceptados.',
  conflict: 'La sala está ocupada: inténtelo de nuevo.',
  invalid_request: 'La petición no es válida.',
  message_not_found: 'Ese mensaje ya no existe.',
  invalid_reason: 'Indique un motivo (1 a 200 caracteres).',
  invalid_code: 'Escriba un código de sala válido (letras y números) o pegue el enlace completo.',
  message_empty: 'Escriba algo antes de enviar.',
  message_too_long: 'El mensaje supera los 280 caracteres.',
  rate_limited: 'Va demasiado rápido: espere un momento.',
  cannot_report_self: 'No puede reportar sus propios mensajes.',
};

export function is_network_error(error: unknown): boolean {
  return !(error instanceof api_error);
}

export function error_message(error: unknown): string {
  if (error instanceof api_error) return messages[error.code] ?? error.message ?? 'Error inesperado.';
  return 'Sin conexión con el servidor. Reintentando…';
}

export function error_code(error: unknown): string {
  return error instanceof api_error ? error.code : 'network_error';
}

/** Códigos tras los cuales la sala no se puede abrir (se muestra la pantalla de error con salida). */
export const fatal_room_errors = new Set(['room_not_found', 'not_in_room', 'unauthorized', 'unauthenticated', 'room_closed', 'not_invited']);
