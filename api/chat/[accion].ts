import { despachar } from '../_lib/despacho.js';
import { handlers_chat } from '../_lib/chat/deps_reales.js';

/**
 * Una sola función para el chat. Rutas públicas (vercel.json): `/api/rooms/chat` → `/api/chat/mensajes`
 * (`GET ?code=` historial, últimos 50, y `POST { code, body }` envío) y
 * `/api/rooms/chat/report` → `/api/chat/report` (`POST { code, message_id, reason }`).
 */
export default despachar({ mensajes: handlers_chat.mensajes, report: handlers_chat.report });
