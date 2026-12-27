/**
 * Endpoints del chat de sala: envoltorios delgados sobre la lógica pura de `api/_lib/chat/`.
 * El servidor decide todo (participación, longitud, frecuencia, filtro); el cliente nunca escribe
 * en `room_messages`. Almacén, emisor (el mismo de las salas) y reloj son inyectables.
 */
import { ApiError } from '../errores.js';
import { ConEstado, crear_handler } from '../handler.js';
import type { emisor_salas } from '../rooms/almacen.js';
import { a_api_error, codigo_de, objeto, un_valor } from '../rooms/servicio.js';
import { select_history } from './history.js';
import { prepare_chat_message, type chat_participants } from './message.js';
import { prepare_report } from './reports.js';

export interface sala_chat extends chat_participants {
  id: string;
}

export interface mensaje_guardado {
  id: string;
  sender_id: string;
  body: string;
  /** ms epoch. */
  created_at: number;
}

/** Puerto de datos del chat. En producción: RPC de `0006_chat.sql` con la service role; en pruebas, PGlite. */
export interface almacen_chat {
  sala(code: string): Promise<sala_chat | null>;
  /** Marcas de tiempo (ms) de los mensajes del jugador en la última ventana de 60 s. */
  recientes(room_id: string, sender_id: string, now: number): Promise<number[]>;
  /** `null` si otra petición del mismo jugador se coló entre la lectura y el guardado: hay que reevaluar. */
  guardar(p: { room_id: string; sender_id: string; body: string; now: number; recientes_vistos: number }): Promise<{ id: string; created_at: number } | null>;
  historial(room_id: string, limite: number): Promise<mensaje_guardado[]>;
  contexto_reporte(room_id: string, message_id: string, reporter_id: string): Promise<{ message: { id: string; sender_id: string } | null; already_reported: boolean }>;
  guardar_reporte(p: { message_id: string; reporter_id: string; reason: string; now: number }): Promise<boolean>;
}

export interface dependencias_chat {
  almacen: almacen_chat;
  emisor: Pick<emisor_salas, 'emitir'>;
  /** ms Unix. */
  ahora(): number;
}

const regex_uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const max_intentos = 3;

const dto = (m: { id: string; sender_id: string; body: string; created_at: number }) => ({
  id: m.id,
  sender_id: m.sender_id,
  body: m.body,
  created_at: new Date(m.created_at).toISOString(),
});

export function crear_handlers_chat(deps: dependencias_chat) {
  async function sala_de(code: string): Promise<sala_chat> {
    const sala = await deps.almacen.sala(code);
    if (!sala) throw new ApiError('room_not_found', 'La sala no existe.');
    return sala;
  }

  /** Orden de errores: sala inexistente 404; luego, quien no participa recibe `not_in_room` antes que cualquier otra validación. */
  async function enviar(user_id: string, body: unknown) {
    const b = objeto(body);
    const code = codigo_de(b.code);
    const sala = await sala_de(code);
    for (let intento = 0; intento < max_intentos; intento++) {
      const now = deps.ahora();
      const recientes = await deps.almacen.recientes(sala.id, user_id, now);
      const r = prepare_chat_message({ sender_id: user_id, participants: sala, body: b.body, recent_sender_timestamps: recientes, now });
      if (!r.ok) throw a_api_error(r.error);
      const guardado = await deps.almacen.guardar({ room_id: sala.id, sender_id: user_id, body: r.value.message.body, now, recientes_vistos: recientes.length });
      if (!guardado) continue;
      const message = dto({ id: guardado.id, sender_id: user_id, body: r.value.message.body, created_at: guardado.created_at });
      try {
        await deps.emisor.emitir(code, [{ type: 'chat', message }]);
      } catch {
        /* best-effort: el historial lo recupera */
      }
      return new ConEstado(201, { message });
    }
    throw new ApiError('conflict', 'Demasiados mensajes simultáneos; inténtalo de nuevo.');
  }

  async function historial(user_id: string, code_crudo: unknown) {
    const code = codigo_de(code_crudo);
    const sala = await sala_de(code);
    const filas = await deps.almacen.historial(sala.id, 50);
    // La regla pura valida participación, orden cronológico y tope de 50; el almacén ya los trae ordenados.
    const r = select_history(filas, user_id, sala);
    if (!r.ok) throw a_api_error(r.error);
    return { messages: filas.slice(filas.length - r.value.length).map(dto) };
  }

  async function reportar(user_id: string, body: unknown) {
    const b = objeto(body);
    const code = codigo_de(b.code);
    const sala = await sala_de(code);
    const message_id = typeof b.message_id === 'string' && regex_uuid.test(b.message_id) ? b.message_id : null;
    const ctx = message_id ? await deps.almacen.contexto_reporte(sala.id, message_id, user_id) : { message: null, already_reported: false };
    const now = deps.ahora();
    const r = prepare_report({
      reporter_id: user_id,
      participants: sala,
      message: ctx.message,
      reason: b.reason,
      existing: ctx.already_reported && message_id ? [{ message_id, reporter_id: user_id }] : [],
      now,
    });
    if (!r.ok) throw a_api_error(r.error);
    if (r.value.report) await deps.almacen.guardar_reporte({ message_id: r.value.report.message_id, reporter_id: user_id, reason: r.value.report.reason, now });
    // Misma respuesta con reporte nuevo o duplicado; nada se emite ni se notifica al reportado.
    return { ok: true };
  }

  return {
    mensajes: crear_handler({
      metodos: ['GET', 'POST'],
      async ejecutar(ctx) {
        if ((ctx.req.method ?? 'GET').toUpperCase() === 'GET') return historial(ctx.user_id, un_valor(ctx.query.code));
        return enviar(ctx.user_id, ctx.body);
      },
    }),
    report: crear_handler({
      metodos: ['POST'],
      ejecutar: (ctx) => reportar(ctx.user_id, ctx.body),
    }),
  };
}

export type handlers_chat = ReturnType<typeof crear_handlers_chat>;
