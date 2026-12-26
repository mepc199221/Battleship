import { fail, ok, type result } from '../errors.js';
import { mask_insults } from './filter.js';
import { check_rate_limit } from './rate_limit.js';
import { validate_message_body } from './validate.js';

export interface chat_participants {
  host_id: string;
  guest_id: string | null;
}

export interface chat_message {
  sender_id: string;
  body: string;
  created_at: number;
}

/** Evento `chat` del canal `room:<code>`: solo el mensaje ya filtrado. */
export interface chat_event {
  type: 'chat';
  sender_id: string;
  body: string;
  created_at: number;
}

/**
 * `POST /api/rooms/chat` (parte pura). Orden: participación → longitud → frecuencia → filtro.
 * Un mensaje inválido no cuenta para el límite de frecuencia (solo cuentan los aceptados).
 * Funciona en cualquier fase de la sala (espera, despliegue, batalla y terminada).
 */
export function prepare_chat_message(p: {
  sender_id: string;
  participants: chat_participants;
  body: unknown;
  /** Marcas de tiempo de los mensajes aceptados de este jugador en esta sala. */
  recent_sender_timestamps: readonly number[];
  now: number;
}): result<{ message: chat_message; event: chat_event }> {
  if (p.sender_id !== p.participants.host_id && p.sender_id !== p.participants.guest_id) return fail('not_in_room');
  const body = validate_message_body(p.body);
  if (!body.ok) return body;
  const limit = check_rate_limit(p.recent_sender_timestamps, p.now);
  if (!limit.ok) return limit;
  const message: chat_message = { sender_id: p.sender_id, body: mask_insults(body.value), created_at: p.now };
  return ok({ message, event: { type: 'chat', ...message } });
}
