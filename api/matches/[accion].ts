import { despachar } from '../_lib/despacho.js';
import { handlers_ranking } from '../_lib/ranking/deps_reales.js';

/**
 * Una sola función para ranking e historial (cupo de Vercel). Rutas públicas (vercel.json):
 * `/api/ranking` → `ranking`, `/api/matches` → `list`; `/api/matches/export?id=` → `export`.
 */
export default despachar({ ranking: handlers_ranking.ranking, list: handlers_ranking.matches, export: handlers_ranking.exportar });
