/**
 * Catálogo de la Fase 3: artículos de partida («defensivo») para salas «artefactos» y práctica contra la computadora.
 * Archivo aparte de `catalogo.ts` para no chocar con la Fase 2 (poderes). La semilla de `item_catalog` vive en
 * `supabase/migrations/0014_salas_artefactos.sql`; una prueba comprueba que ambas coinciden.
 */
import type { item_catalogo } from './catalogo.js';

export const catalogo_fase3: readonly item_catalogo[] = [
  // Desvío de misil: 2 cargas por partida; consumible (se descuenta al declararlo en `ready`); cpu (práctica) y online («artefactos»).
  { id: 'desvio', kind: 'defensivo', rarity: 'rara', price: 350, modes: ['cpu', 'online'], permanent: false, max_stock: 5, slots: [], sort: 17 },
];
