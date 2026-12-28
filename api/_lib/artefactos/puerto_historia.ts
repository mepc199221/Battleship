/** Implementación del puerto de artefactos que usa historia (premio en Anclas, referencia de partida). */
import type { puerto_artefactos_historia } from '../historia/tipos.js';
import { preparar_premio, type dependencias_artefactos } from './servicio.js';

export function crear_puerto_historia(deps: dependencias_artefactos): puerto_artefactos_historia {
  return {
    preparar: (user_id, d) => preparar_premio(deps, user_id, d),
    ref_partida: (user_id, run_id) => deps.cripto.indice_ref(user_id, `run:${run_id}`),
  };
}
