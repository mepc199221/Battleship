/** Dependencias de producción de artefactos. */
import { cliente_admin } from '../supabase_admin.js';
import { almacen_artefactos_por_rpc } from './almacen_rpc.js';
import { crear_cripto } from './cripto.js';
import { crear_handlers_artefactos, type dependencias_artefactos } from './servicio.js';

export const deps_artefactos: dependencias_artefactos = {
  almacen: almacen_artefactos_por_rpc(async (funcion, args) => {
    const { data, error } = await cliente_admin().rpc(funcion, args);
    if (error) throw error;
    return data;
  }),
  cripto: crear_cripto(),
  ahora: () => Date.now(),
};

export const handlers_artefactos = crear_handlers_artefactos(deps_artefactos);
