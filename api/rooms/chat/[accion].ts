import { despachar } from '../../_lib/despacho.js';
import { handlers_chat } from '../../_lib/chat/deps_reales.js';

/**
 * Una sola función para el chat. `/api/rooms/chat` se reescribe a `/api/rooms/chat/mensajes`
 * (vercel.json): `GET ?code=` historial (últimos 50) y `POST { code, body }` envío.
 * `POST /api/rooms/chat/report { code, message_id, reason }` reporta un mensaje.
 */
export default despachar({ mensajes: handlers_chat.mensajes, report: handlers_chat.report });
