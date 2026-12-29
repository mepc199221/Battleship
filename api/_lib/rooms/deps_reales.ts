/**
 * Dependencias de producción de los endpoints de salas: Supabase con la service role.
 * Nunca se importa desde `src/`. Las pruebas usan dobles (`tests/online/salas_dobles.ts`).
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { create_rng } from '../../../src/engine/rng.js';
import { crear_cripto } from '../artefactos/cripto.js';
import { cliente_admin } from '../supabase_admin.js';
import { almacen_por_rpc } from './almacen.js';
import { crear_handlers_salas, type dependencias_salas } from './servicio.js';

const cripto = crear_cripto();

export const dependencias_salas_reales: dependencias_salas = {
  almacen: almacen_por_rpc(async (funcion, args) => {
    const { data, error } = await cliente_admin().rpc(funcion, args);
    if (error) throw new Error(`rpc ${funcion} falló: ${error.code ?? 'error'}`);
    return data;
  }),
  emisor: {
    async emitir(code, eventos) {
      await difundir(`room:${code}`, eventos.map((e) => ({ event: e.type, payload: e })));
    },
    async notificar(user_id, aviso) {
      await difundir(`user:${user_id}`, [{ event: aviso.type, payload: aviso }]);
    },
  },
  amistades: {
    async estado(a, b) {
      const { data, error } = await cliente_admin()
        .from('friendships')
        .select('status')
        .or(`and(requester_id.eq.${a},addressee_id.eq.${b}),and(requester_id.eq.${b},addressee_id.eq.${a})`)
        .maybeSingle();
      if (error) throw new Error('consulta de amistades falló');
      const status = (data as { status?: string } | null)?.status;
      return status === 'accepted' || status === 'blocked' || status === 'pending' ? status : 'none';
    },
  },
  ahora: () => Date.now(),
  rng: () => create_rng(randomBytes(4).readUInt32BE(0)),
  nuevo_id: () => randomUUID(),
  indice_sala: (user_id, room_id) => cripto.indice_ref(user_id, `sala:${room_id}`),
};

/** Broadcast por la API REST de Realtime (sin WebSocket: válido en funciones serverless). */
async function difundir(topic: string, mensajes: Array<{ event: string; payload: unknown }>): Promise<void> {
  const url = process.env.SUPABASE_URL;
  const clave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !clave) return;
  // Los canales son privados (el proyecto solo admite privados): un `private: false` recibe 403 de Realtime.
  const r = await fetch(`${url}/realtime/v1/api/broadcast`, {
    signal: AbortSignal.timeout(3000),
    method: 'POST',
    headers: { apikey: clave, Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: mensajes.map((m) => ({ topic, event: m.event, payload: m.payload, private: true })) }),
  }).catch(() => null);
  // Un fallo de difusión no debe tumbar la jugada (el cliente se reconcilia por sondeo), pero no puede pasar callado.
  if (!r?.ok) console.error(`broadcast_fallido topic=${topic.startsWith('room:') ? 'room' : 'user'} estado=${r?.status ?? 'sin_respuesta'}`);
}

export const handlers_salas = crear_handlers_salas(dependencias_salas_reales);
