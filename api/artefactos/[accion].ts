import { handlers_artefactos } from '../_lib/artefactos/deps_reales.js';
import { despachar } from '../_lib/despacho.js';
import type { peticion_api, respuesta_api } from '../_lib/handler.js';
import { con_cuerpo_crudo } from '../_lib/recargas/cuerpo_crudo.js';
import { handlers_recargas } from '../_lib/recargas/deps_reales.js';

/**
 * El cuerpo no se interpreta antes de llegar aquí: los avisos de las pasarelas (webhooks) se firman sobre los bytes exactos y el
 * envoltorio de abajo lo lee a mano y rehace `req.body` para el resto de acciones.
 */
export const config = { api: { bodyParser: false } };

const despacho = despachar({
  catalogo: handlers_artefactos.catalogo,
  inventario: handlers_artefactos.inventario,
  saldo: handlers_artefactos.saldo,
  comprar: handlers_artefactos.comprar,
  equipar: handlers_artefactos.equipar,
  bonificacion: handlers_artefactos.bonificacion,
  historial: handlers_artefactos.historial,
  partidas: handlers_artefactos.partidas,
  // Fase 4 · Recargas (misma función: el cupo de Vercel no cambia). Todo apagado salvo RECARGAS=on y pasarelas configuradas.
  recarga_paquetes: handlers_recargas.paquetes,
  recarga_crear: handlers_recargas.crear,
  recarga_estado: handlers_recargas.estado,
  recarga_ves_referencia: handlers_recargas.ves_referencia,
  recarga_recibos: handlers_recargas.recibos,
  recarga_webhook_stripe: handlers_recargas.webhook_stripe,
  recarga_webhook_paypal: handlers_recargas.webhook_paypal,
  recarga_ves_pendientes: handlers_recargas.ves_pendientes,
  recarga_ves_resolver: handlers_recargas.ves_resolver,
  recarga_conciliar: handlers_recargas.conciliar,
});

/** `/api/artefactos/{catalogo,inventario,saldo,comprar,equipar,bonificacion,historial}` y `/api/artefactos/recarga_*`. */
export default async function handler(req: peticion_api, res: respuesta_api): Promise<void> {
  await con_cuerpo_crudo(req);
  await despacho(req, res);
}
