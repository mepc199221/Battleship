import { despachar } from '../_lib/despacho.js';
import { handlers_historia } from '../_lib/historia/deps_reales.js';

/** Una sola función para el modo historia (cupo de Vercel): `/api/historia/{inicio,fin,progreso,ranking}`. */
export default despachar({ inicio: handlers_historia.inicio, fin: handlers_historia.fin, progreso: handlers_historia.progreso, ranking: handlers_historia.ranking });
