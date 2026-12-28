/**
 * Configuración de recargas: TODO sale de variables de entorno del servidor (nunca del código ni del repositorio) y se lee en cada
 * llamada, para que las pruebas inyecten un entorno propio. Todo apagado por defecto: sin `RECARGAS=on` y sin las claves de cada
 * pasarela, la API responde `recargas_no_disponibles`. Lista de nombres exactos: docs/artefactos/RECARGAS_ACTIVACION.md.
 */
export type entorno = Record<string, string | undefined>;

/** Versión vigente de los Términos de compra (se guarda solo esta versión y la fecha de aceptación). */
export const version_terminos = '2026-12-28-borrador';

export type metodo_pago = 'stripe' | 'paypal' | 'pago_movil' | 'transferencia' | 'simulada';
export const metodos_publicos = ['stripe', 'paypal', 'pago_movil', 'transferencia'] as const;
export type metodo_publico = (typeof metodos_publicos)[number];
export const es_metodo_ves = (m: string): boolean => m === 'pago_movil' || m === 'transferencia';

const activo = (v: string | undefined): boolean => v?.trim().toLowerCase() === 'on';
const texto = (v: string | undefined): string | null => (v && v.trim() ? v.trim() : null);

function entero(v: string | undefined, por_defecto: number, min: number, max: number): number {
  const n = Number(v);
  return v !== undefined && v.trim() !== '' && Number.isFinite(n) && n >= min && n <= max ? n : por_defecto;
}

export interface datos_cobro_ves {
  pago_movil: { banco: string; telefono: string; documento: string } | null;
  transferencia: { banco: string; cuenta: string; documento: string; titular: string } | null;
}

export interface config_recargas {
  /** Interruptor general. */
  activas: boolean;
  /** URL pública de la app (para los retornos del checkout). */
  url_base: string | null;
  cron_secret: string | null;
  admin_secret: string | null;
  stripe: { activo: boolean; clave: string | null; secreto_webhook: string | null };
  paypal: { activo: boolean; id: string | null; secreto: string | null; webhook_id: string | null; sandbox: boolean };
  ves: {
    /** Interruptor propio de los pagos en bolívares. */
    activo: boolean;
    vigencia_min: number;
    /** Horas que un pedido por verificar espera al dueño antes de caducar. */
    verificacion_h: number;
    /** Horas tras vencer la cotización en las que aún se puede reclamar un pago ya hecho. */
    reclamo_h: number;
    /** Porcentaje del monto cotizado que puede faltar por comisiones bancarias. */
    tolerancia_pct: number;
    cobro: datos_cobro_ves;
  };
  tasa: {
    url: string | null;
    campo: string | null;
    manual: string | null;
    manual_at: string | null;
    solo_manual: boolean;
    max_edad_h: number;
    ttl_min: number;
    margen_pct: number;
    salto_max_pct: number;
  };
  limites: { antiguedad_h: number; dia_n: number; dia_usd_cents: number; mes_usd_cents: number; ves_dia_n: number; ves_dia_usd_cents: number; ves_por_verificar_max: number };
}

export function leer_config(env: entorno = process.env): config_recargas {
  const cobro: datos_cobro_ves = { pago_movil: null, transferencia: null };
  const pm = [texto(env.VES_PAGO_MOVIL_BANCO), texto(env.VES_PAGO_MOVIL_TELEFONO), texto(env.VES_PAGO_MOVIL_DOCUMENTO)];
  if (pm.every((x) => x)) cobro.pago_movil = { banco: pm[0]!, telefono: pm[1]!, documento: pm[2]! };
  const tr = [texto(env.VES_TRANSFERENCIA_BANCO), texto(env.VES_TRANSFERENCIA_CUENTA), texto(env.VES_TRANSFERENCIA_DOCUMENTO), texto(env.VES_TRANSFERENCIA_TITULAR)];
  if (tr.every((x) => x)) cobro.transferencia = { banco: tr[0]!, cuenta: tr[1]!, documento: tr[2]!, titular: tr[3]! };
  return {
    activas: activo(env.RECARGAS),
    url_base: texto(env.RECARGAS_URL_BASE)?.replace(/\/+$/, '') ?? null,
    cron_secret: texto(env.CRON_SECRET),
    admin_secret: texto(env.RECARGAS_ADMIN_SECRET),
    stripe: { activo: activo(env.STRIPE_ENABLED), clave: texto(env.STRIPE_SECRET_KEY), secreto_webhook: texto(env.STRIPE_WEBHOOK_SECRET) },
    paypal: {
      activo: activo(env.PAYPAL_ENABLED), id: texto(env.PAYPAL_CLIENT_ID), secreto: texto(env.PAYPAL_CLIENT_SECRET),
      webhook_id: texto(env.PAYPAL_WEBHOOK_ID), sandbox: (env.PAYPAL_ENV ?? 'sandbox').trim().toLowerCase() !== 'live',
    },
    ves: {
      activo: activo(env.RECARGAS_VES),
      vigencia_min: entero(env.VES_COTIZACION_MIN, 15, 1, 120),
      verificacion_h: entero(env.VES_VERIFICACION_H, 72, 1, 24 * 14),
      reclamo_h: entero(env.VES_RECLAMO_H, 48, 0, 24 * 14),
      tolerancia_pct: entero(env.VES_TOLERANCIA_PCT, 0, 0, 10),
      cobro,
    },
    tasa: {
      url: texto(env.TASA_VES_URL),
      campo: texto(env.TASA_VES_CAMPO),
      manual: texto(env.TASA_VES_MANUAL),
      manual_at: texto(env.TASA_VES_MANUAL_AT),
      solo_manual: (env.TASA_VES_MODO ?? '').trim().toLowerCase() === 'manual',
      max_edad_h: entero(env.TASA_VES_MAX_EDAD_H, 24, 1, 24 * 7),
      ttl_min: entero(env.TASA_VES_TTL_MIN, 30, 1, 24 * 60),
      margen_pct: entero(env.TASA_VES_MARGEN_PCT, 0, 0, 50),
      salto_max_pct: entero(env.TASA_VES_SALTO_MAX_PCT, 25, 1, 500),
    },
    limites: {
      antiguedad_h: entero(env.RECARGAS_ANTIGUEDAD_H, 24, 0, 24 * 30),
      dia_n: entero(env.RECARGAS_LIMITE_DIA, 3, 1, 50),
      dia_usd_cents: entero(env.RECARGAS_LIMITE_DIA_USD, 50, 1, 1000) * 100,
      mes_usd_cents: entero(env.RECARGAS_LIMITE_MES_USD, 200, 1, 10000) * 100,
      ves_dia_n: entero(env.VES_LIMITE_DIA, 2, 1, 20),
      ves_dia_usd_cents: entero(env.VES_LIMITE_DIA_USD, 20, 1, 1000) * 100,
      ves_por_verificar_max: entero(env.VES_POR_VERIFICAR_MAX, 2, 1, 10),
    },
  };
}

/** Pasarelas con claves completas (con o sin interruptor general: los avisos de cobros ya hechos se procesan siempre). */
export const stripe_configurado = (c: config_recargas): boolean => c.stripe.activo && !!c.stripe.clave && !!c.stripe.secreto_webhook;
export const paypal_configurado = (c: config_recargas): boolean => c.paypal.activo && !!c.paypal.id && !!c.paypal.secreto && !!c.paypal.webhook_id;
