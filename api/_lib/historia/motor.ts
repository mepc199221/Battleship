/** Adaptador del motor determinista del modo historia (src/engine/historia). Firma fija acordada con el cliente. */
import { simular_ruta as simular_ruta_real } from '../../../src/engine/historia/index.js';
import type { simulador } from './tipos.js';

export const simular_ruta: simulador = (e) => simular_ruta_real(e);
