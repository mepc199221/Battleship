/** Dependencias de producción del chat: Supabase con la service role y el MISMO emisor Realtime de las salas. */
import { cliente_admin } from '../supabase_admin.js';
import { dependencias_salas_reales } from '../rooms/deps_reales.js';
import { almacen_chat_por_rpc } from './almacen_rpc.js';
import { crear_handlers_chat } from './servicio.js';

export const handlers_chat = crear_handlers_chat({
  almacen: almacen_chat_por_rpc(async (funcion, args) => {
    const { data, error } = await cliente_admin().rpc(funcion, args);
    if (error) throw new Error(`rpc ${funcion} falló: ${error.code ?? 'error'}`);
    return data;
  }),
  emisor: dependencias_salas_reales.emisor,
  ahora: () => Date.now(),
});
