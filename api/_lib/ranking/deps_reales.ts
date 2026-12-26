/** Dependencias de producción de ranking e historial: Supabase con la service role. */
import { cliente_admin } from '../supabase_admin.js';
import { almacen_ranking_por_rpc } from './almacen_rpc.js';
import { crear_handlers_ranking } from './servicio.js';

export const handlers_ranking = crear_handlers_ranking({
  almacen: almacen_ranking_por_rpc(async (funcion, args) => {
    const { data, error } = await cliente_admin().rpc(funcion, args);
    if (error) throw new Error(`rpc ${funcion} falló: ${error.code ?? 'error'}`);
    return data;
  }),
});
