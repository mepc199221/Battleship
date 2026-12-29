import { load_stored_session } from '../auth/auth_service';
import { api, get_access_token, set_access_token } from '../http';
import type { ranking_global_response } from '../ranking/types';
import type { anclas_fin, linea_equipo_api } from '../artefactos/types';

/**
 * Capa de servicio del modo historia (docs/historia/DISENO.md). El servidor elige la semilla y reejecuta la partida;
 * el cliente solo envía los eventos. Sin sesión (o sin backend) se juega en local y no se guarda.
 */
export interface inicio_respuesta {
  run_id: string;
  seed: number;
  level: 1 | 2 | 3;
  started_at: string;
}

export interface evento_disparo {
  t: number;
  x: number;
  y: number;
}
export interface evento_carril {
  t: number;
  c: -1 | 0 | 1;
}

/**
 * Uso de equipo (instante en ms de la ruta). Sin `item` = Radio; lo demás solo si se llevó equipado (Fase 2: `escudo`, `fuego`,
 * `hielo`, `rayo`, `corrosion`). `x`,`y` (cursor normalizado, -1..1) solo en `rayo` y `corrosion`.
 */
export interface evento_uso {
  t: number;
  item?: 'radio' | 'reparacion' | 'escudo' | 'fuego' | 'hielo' | 'rayo' | 'corrosion';
  x?: number;
  y?: number;
}

export interface fin_respuesta {
  status: 'completada' | 'derrota' | 'invalida' | string;
  score: number;
  stars: 0 | 1 | 2 | 3;
  conquistado: boolean;
  progreso?: pais_progreso;
  /** Campaña: puntos de historia acumulados y países que esta conquista acaba de abrir. */
  puntos_totales?: number;
  desbloqueados_nuevos?: string[];
  /** Premio en Anclas (solo si el servidor tiene monedero). */
  anclas?: anclas_fin;
}

export interface pais_progreso {
  country: string;
  conquered_at: string | null;
  best_score: number;
  best_time_ms: number | null;
  stars: number;
}

/** `equipo` (consumibles que se llevan) solo viaja si hay alguno: sin él el cuerpo es el de siempre. */
export const iniciar = (country: string, equipo: linea_equipo_api[] = []) =>
  api.post<inicio_respuesta>('/api/historia/inicio', { country, ...(equipo.length > 0 ? { equipo } : {}) });

/** `usos` (Radio y Reparación) solo viaja si hubo alguno: sin él el cuerpo es el de siempre (compatible con servidores antiguos). */
export const finalizar = (run_id: string, eventos: evento_disparo[], carriles: evento_carril[], usos: evento_uso[] = []) =>
  api.post<fin_respuesta>('/api/historia/fin', { run_id, eventos, carril: carriles, ...(usos.length > 0 ? { usos } : {}) });

export interface progreso_respuesta {
  paises: pais_progreso[];
  /** Campaña (servidor): países abiertos, próximos a abrir y totales. Ausentes en servidores antiguos. */
  desbloqueados?: string[];
  siguientes?: string[];
  puntos_totales?: number;
  estrellas_totales?: number;
  conquistados_total?: number;
}

/** Ranking global del modo historia (exige sesión: sin ella el servidor responde 401). */
export const obtener_ranking_global = () => api.get<ranking_global_response>('/api/historia/ranking');

export const progreso = () => api.get<progreso_respuesta>('/api/historia/progreso');

/**
 * ¿Hay sesión online con la que guardar? Si el token aún no está en memoria (la web se abrió directamente en el
 * modo historia) se reutiliza el de la sesión guardada en este navegador. Si ya caducó, el servidor responde 401
 * y la ruta se juega en local sin guardar (aviso en pantalla).
 */
export const hay_sesion = (): boolean => {
  if (get_access_token() === null) {
    const guardada = load_stored_session();
    if (guardada) set_access_token(guardada.access_token);
  }
  return get_access_token() !== null;
};
