import { api, get_access_token } from '../http';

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

export interface fin_respuesta {
  status: 'completada' | 'derrota' | 'invalida' | string;
  score: number;
  stars: 0 | 1 | 2 | 3;
  conquistado: boolean;
  progreso?: pais_progreso;
}

export interface pais_progreso {
  country: string;
  conquered_at: string | null;
  best_score: number;
  best_time_ms: number | null;
  stars: number;
}

export const iniciar = (country: string) => api.post<inicio_respuesta>('/api/historia/inicio', { country });

export const finalizar = (run_id: string, eventos: evento_disparo[], carriles: evento_carril[]) =>
  api.post<fin_respuesta>('/api/historia/fin', { run_id, eventos, carril: carriles });

export const progreso = () => api.get<{ paises: pais_progreso[] }>('/api/historia/progreso');

/** ¿Hay sesión online con la que guardar? */
export const hay_sesion = (): boolean => get_access_token() !== null;
