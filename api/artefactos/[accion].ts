import { handlers_artefactos } from '../_lib/artefactos/deps_reales.js';
import { despachar } from '../_lib/despacho.js';

/** Una sola función para artefactos (cupo de Vercel): `/api/artefactos/{catalogo,inventario,saldo,comprar,equipar,bonificacion,historial}`. */
export default despachar({
  catalogo: handlers_artefactos.catalogo,
  inventario: handlers_artefactos.inventario,
  saldo: handlers_artefactos.saldo,
  comprar: handlers_artefactos.comprar,
  equipar: handlers_artefactos.equipar,
  bonificacion: handlers_artefactos.bonificacion,
  historial: handlers_artefactos.historial,
  partidas: handlers_artefactos.partidas,
});
