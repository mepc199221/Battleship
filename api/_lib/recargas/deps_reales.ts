/** Dependencias de producción de recargas: base real (RPC con service_role), cifrado real y pasarelas con las claves del entorno. */
import { randomUUID } from 'node:crypto';
import { cliente_admin } from '../supabase_admin.js';
import { deps_artefactos } from '../artefactos/deps_reales.js';
import { almacen_recargas_por_rpc } from './almacen_rpc.js';
import { leer_config, paypal_configurado, stripe_configurado } from './config.js';
import { crear_cripto_recargas } from './cripto.js';
import { crear_pasarela_paypal } from './pasarela_paypal.js';
import { crear_pasarela_stripe } from './pasarela_stripe.js';
import { crear_handlers_recargas, type dependencias_recargas } from './servicio.js';
import { crear_servicio_tasa } from './tasa.js';

const almacen = almacen_recargas_por_rpc(async (funcion, args) => {
  const { data, error } = await cliente_admin().rpc(funcion, args);
  if (error) throw error;
  return data;
});

export const deps_recargas: dependencias_recargas = {
  almacen,
  art: deps_artefactos,
  cripto: crear_cripto_recargas(),
  tasa: crear_servicio_tasa({ almacen, fetch: (...a) => fetch(...a), ahora: () => Date.now(), registrar: (e) => console.warn(`recargas:${e}`) }),
  obtener_pasarela(metodo) {
    const cfg = leer_config();
    if (metodo === 'stripe' && stripe_configurado(cfg)) {
      return crear_pasarela_stripe({ clave: cfg.stripe.clave as string, secreto_webhook: cfg.stripe.secreto_webhook as string, fetch: (...a) => fetch(...a) });
    }
    if (metodo === 'paypal' && paypal_configurado(cfg)) {
      return crear_pasarela_paypal({
        id: cfg.paypal.id as string, secreto: cfg.paypal.secreto as string, webhook_id: cfg.paypal.webhook_id as string,
        sandbox: cfg.paypal.sandbox, fetch: (...a) => fetch(...a), ahora: () => Date.now(),
      });
    }
    return null; // la pasarela simulada nunca se enlaza en producción
  },
  verificador: null, // sin API bancaria: confirma el dueño a mano (RECARGAS_ADMIN_SECRET)
  ahora: () => Date.now(),
  uuid: () => randomUUID(),
};

export const handlers_recargas = crear_handlers_recargas(deps_recargas);
