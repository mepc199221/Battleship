import { despachar } from '../_lib/despacho.js';
import { handlers_chat } from '../_lib/chat/deps_reales.js';
import { handlers_salas as h } from '../_lib/rooms/deps_reales.js';

/**
 * Una sola función para /api/rooms/* (cupo de Vercel). `POST /api/rooms` se reescribe a
 * `/api/rooms/crear` (vercel.json). Cada handler valida su método HTTP.
 * `chat` es una red de seguridad: `/api/rooms/chat` también casa con este archivo y debe seguir dando el chat.
 */
export default despachar({
  crear: h.create,
  join: h.join,
  info: h.info,
  ready: h.ready,
  shoot: h.shoot,
  state: h.state,
  heartbeat: h.heartbeat,
  tick: h.tick,
  abandon: h.abandon,
  rematch: h.rematch,
  challenge: h.challenge,
  chat: handlers_chat.mensajes,
});
