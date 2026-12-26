import { fail, ok, type result } from '../errors.js';
import type { chat_message, chat_participants } from './message';

export const history_limit = 50;

/** Últimos 50 mensajes en orden cronológico, solo para participantes. */
export function select_history(
  messages: readonly chat_message[],
  user_id: string,
  participants: chat_participants,
  limit = history_limit,
): result<chat_message[]> {
  if (user_id !== participants.host_id && user_id !== participants.guest_id) return fail('not_in_room');
  const sorted = [...messages].sort((a, b) => a.created_at - b.created_at);
  return ok(sorted.slice(Math.max(0, sorted.length - limit)));
}
