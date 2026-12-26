import { fail, ok, type result } from '../errors.js';
import type { chat_participants } from './message';

export const max_reason_length = 200;

export interface reportable_message {
  id: string;
  sender_id: string;
}

export interface chat_report {
  message_id: string;
  reporter_id: string;
  reason: string;
  created_at: number;
}

/**
 * `POST /api/rooms/chat/report` (parte pura). Unicidad `(message_id, reporter_id)`: un duplicado
 * se ignora (`duplicate: true`, sin fila nueva). Solo se guardan id de mensaje, reportante, motivo y hora.
 */
export function prepare_report(p: {
  reporter_id: string;
  participants: chat_participants;
  /** Mensaje de ESTA sala, o null si no existe en ella. */
  message: reportable_message | null;
  reason: unknown;
  existing: readonly Pick<chat_report, 'message_id' | 'reporter_id'>[];
  now: number;
}): result<{ report: chat_report | null; duplicate: boolean }> {
  const { host_id, guest_id } = p.participants;
  if (p.reporter_id !== host_id && p.reporter_id !== guest_id) return fail('not_in_room');
  if (!p.message) return fail('message_not_found');
  if (p.message.sender_id === p.reporter_id) return fail('cannot_report_self');
  const reason = typeof p.reason === 'string' ? p.reason.trim() : '';
  if (reason.length === 0 || [...reason].length > max_reason_length) return fail('invalid_reason');
  if (p.existing.some((r) => r.message_id === p.message!.id && r.reporter_id === p.reporter_id)) return ok({ report: null, duplicate: true });
  return ok({ report: { message_id: p.message.id, reporter_id: p.reporter_id, reason, created_at: p.now }, duplicate: false });
}
