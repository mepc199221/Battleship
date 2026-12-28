/** Dependencias de producción del modo historia. */
import { randomInt } from 'node:crypto';
import { country_catalog } from '../../../src/data/country_catalog.js';
import { deps_artefactos } from '../artefactos/deps_reales.js';
import { crear_puerto_historia } from '../artefactos/puerto_historia.js';
import { cliente_admin } from '../supabase_admin.js';
import { crear_almacen_historia } from './almacen_supabase.js';
import { simular_ruta } from './motor.js';
import { crear_handlers_historia } from './servicio.js';

const niveles = new Map(country_catalog.map((c) => [c.name_en, c.level]));

export const handlers_historia = crear_handlers_historia({
  almacen: crear_almacen_historia(cliente_admin),
  simular: simular_ruta,
  nivel_de_pais: (country) => niveles.get(country),
  // Semilla impredecible (CSPRNG) y que cabe en int32 para el motor.
  semilla: () => randomInt(1, 2 ** 31 - 1),
  ahora: () => Date.now(),
  artefactos: crear_puerto_historia(deps_artefactos),
});
