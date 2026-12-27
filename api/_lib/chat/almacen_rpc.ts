/** Adaptador del puerto `almacen_chat` sobre las funciones SQL de `0006_chat.sql`. */
import type { almacen_chat } from './servicio.js';

export type rpc_chat = (
  funcion: 'chat_room' | 'chat_recent' | 'chat_send' | 'chat_history' | 'chat_report_context' | 'chat_report_save',
  args: Record<string, unknown>,
) => Promise<unknown>;

export function almacen_chat_por_rpc(rpc: rpc_chat): almacen_chat {
  return {
    async sala(code) {
      return ((await rpc('chat_room', { p_code: code })) as { id: string; host_id: string; guest_id: string | null } | null) ?? null;
    },
    async recientes(room_id, sender_id, now) {
      return ((await rpc('chat_recent', { p_room: room_id, p_sender: sender_id, p_now_ms: now })) as number[] | null) ?? [];
    },
    async guardar(p) {
      return ((await rpc('chat_send', { p_room: p.room_id, p_sender: p.sender_id, p_body: p.body, p_now_ms: p.now, p_expected_recent: p.recientes_vistos })) as { id: string; created_at: number } | null) ?? null;
    },
    async historial(room_id, limite) {
      return ((await rpc('chat_history', { p_room: room_id, p_limit: limite })) as Array<{ id: string; sender_id: string; body: string; created_at: number }> | null) ?? [];
    },
    async contexto_reporte(room_id, message_id, reporter_id) {
      const r = (await rpc('chat_report_context', { p_room: room_id, p_message: message_id, p_reporter: reporter_id })) as {
        message: { id: string; sender_id: string } | null;
        already_reported: boolean;
      };
      return { message: r.message ?? null, already_reported: Boolean(r.already_reported) };
    },
    async guardar_reporte(p) {
      return (await rpc('chat_report_save', { p_message: p.message_id, p_reporter: p.reporter_id, p_reason: p.reason, p_now_ms: p.now })) === true;
    },
  };
}
