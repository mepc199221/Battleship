/**
 * Recargas de Anclas (Fase 4). Reglas de oro:
 *  - El servidor es la autoridad: el cliente solo envía el id del paquete y el método; precio, Anclas y cotización salen de la base y
 *    quedan fijados (cifrados) en el pedido; nunca se recalculan después.
 *  - Acreditar = SOLO tras consultar a la pasarela el estado real (importe, moneda, referencia del pedido) o, en bolívares, tras la
 *    confirmación del dueño. Ninguna señal del navegador acredita. La firma del aviso solo identifica el pedido.
 *  - Todo movimiento de Anclas es una transacción (pedido + monedero con compare-and-swap + asiento del libro, origen `compra`).
 *  - Los registros no llevan ids, saldos, importes ni referencias.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import { ApiError } from '../errores.js';
import { crear_handler, type peticion_api } from '../handler.js';
import type { dependencias_artefactos } from '../artefactos/servicio.js';
import { cargar_estado, max_reintentos_cas } from '../artefactos/servicio.js';
import {
  es_metodo_ves, leer_config, paypal_configurado, stripe_configurado, version_terminos,
  type config_recargas, type entorno, type metodo_pago, type metodo_publico,
} from './config.js';
import type { cripto_recargas } from './cripto.js';
import type { servicio_tasa } from './tasa.js';
import type {
  almacen_recargas, consulta_pago, detalle_pedido, estado_pedido, fila_pedido, paquete_recarga, pasarela, verificador_bancario,
} from './tipos.js';
import { leer_crear, leer_ref_query, leer_resolver, leer_sin_cuerpo, leer_ves_referencia, regex_uuid } from './validar.js';
import {
  convertir_usd_a_ves_minor, fecha_de_pago_valida, monto_cubre_cotizacion, normalizar_referencia, parsear_monto_ves, texto_tasa,
} from './ves.js';

export const vigencia_pedido_ms = 60 * 60_000;
const dia_ms = 86_400_000;
const estados_acreditables: estado_pedido[] = ['pendiente', 'expirado', 'fallido'];

export interface dependencias_recargas {
  almacen: almacen_recargas;
  /** Monedero y libro de Fase 1 (saldo cifrado). */
  art: dependencias_artefactos;
  cripto: cripto_recargas;
  tasa: servicio_tasa;
  /** Pasarela ya construida para ese método con las claves del entorno, o `null` si no está configurada. */
  obtener_pasarela(metodo: 'stripe' | 'paypal' | 'simulada'): pasarela | null;
  /** API bancaria o agregador (ninguno por defecto: confirma el dueño). */
  verificador?: verificador_bancario | null;
  env?(): entorno;
  ahora(): number;
  uuid(): string;
}

export type accion_sync = 'acreditado' | 'revertido' | 'estado' | 'nada' | 'revision' | 'desconocido';

const no_disponible = () => new ApiError('recargas_no_disponibles', 'Las recargas no están disponibles.');
const no_encontrado = () => new ApiError('not_found', 'Pedido no encontrado.');
const limite = (seg: number) => {
  const e = new ApiError('rate_limited', 'Demasiadas recargas. Inténtalo más tarde.');
  e.retry_after_s = seg;
  return e;
};

/** Comparación en tiempo constante de un `Authorization: Bearer <secreto>` con el secreto del servidor (sin secreto configurado: nunca). */
export function secreto_valido(cabecera: string | string[] | undefined, secreto: string | null): boolean {
  if (!secreto) return false;
  const c = Array.isArray(cabecera) ? cabecera[0] : cabecera;
  const m = c ? /^Bearer\s+(.+)$/.exec(c) : null;
  if (!m) return false;
  const h = (s: string) => createHash('sha256').update(s).digest();
  return timingSafeEqual(h(m[1].trim()), h(secreto));
}

export function crear_handlers_recargas(deps: dependencias_recargas) {
  const { almacen, cripto, art } = deps;
  const config = (): config_recargas => leer_config(deps.env?.() ?? process.env);
  const iso = (ms: number) => new Date(ms).toISOString();

  // ── Disponibilidad ─────────────────────────────────────────────────────────────────────────────────────────────────────
  function requerir_activas(cfg: config_recargas): void {
    if (!cfg.activas) throw no_disponible();
  }

  /** ¿El método está configurado y encendido? (sin mirar la tasa: eso lo hace la cotización). */
  function metodo_habilitado(cfg: config_recargas, m: metodo_publico): boolean {
    if (m === 'stripe') return !!cfg.url_base && stripe_configurado(cfg);
    if (m === 'paypal') return !!cfg.url_base && paypal_configurado(cfg);
    return cfg.ves.activo && !!cfg.ves.cobro[m];
  }

  async function metodos_disponibles(cfg: config_recargas): Promise<{ metodos: metodo_publico[]; ves: Awaited<ReturnType<servicio_tasa['disponible']>> }> {
    const habilitados = (['stripe', 'paypal', 'pago_movil', 'transferencia'] as const).filter((m) => metodo_habilitado(cfg, m));
    const ves = habilitados.some(es_metodo_ves) ? await deps.tasa.disponible() : null;
    // Los bolívares solo se ofrecen si hay una tasa vigente: nunca se adivina.
    return { metodos: habilitados.filter((m) => !es_metodo_ves(m) || ves), ves };
  }

  const margen_bps = (cfg: config_recargas) => Math.round(cfg.tasa.margen_pct * 100);

  // ── Lectura del pedido propio ──────────────────────────────────────────────────────────────────────────────────────────
  async function pedido_propio(user_id: string, ref: string): Promise<{ fila: fila_pedido; det: detalle_pedido }> {
    const fila = await almacen.leer_pedido(ref);
    if (!fila || fila.user_id !== user_id) throw no_encontrado(); // ajeno e inexistente son indistinguibles: no se puede enumerar
    return { fila, det: cripto.abrir_pedido(user_id, fila.detalle_cifrado) };
  }

  function instrucciones(cfg: config_recargas, metodo: metodo_pago): Record<string, string> | null {
    if (metodo === 'pago_movil' && cfg.ves.cobro.pago_movil) return { ...cfg.ves.cobro.pago_movil };
    if (metodo === 'transferencia' && cfg.ves.cobro.transferencia) return { ...cfg.ves.cobro.transferencia };
    return null;
  }

  function vista_pedido(cfg: config_recargas, fila: fila_pedido, det: detalle_pedido, ahora: number) {
    const vencido = (fila.estado === 'pendiente' || fila.estado === 'por_verificar') && Date.parse(fila.expira_at) <= ahora;
    const estado: estado_pedido = vencido ? 'expirado' : fila.estado;
    const v = det.ves;
    return {
      ref: fila.id,
      metodo: fila.metodo,
      estado,
      paquete_id: det.paquete_id,
      anclas: det.anclas,
      usd_minor: det.usd_minor,
      creado_at: fila.creado_at,
      expira_at: fila.expira_at,
      ...(fila.estado === 'pendiente' && !vencido && det.url ? { url: det.url } : {}),
      ...(v
        ? {
            ves: {
              ves_minor: v.ves_minor, tasa: texto_tasa(v.tasa_micro), tasa_at: iso(v.tasa_ts), vence_at: iso(v.vence_ms),
              codigo: fila.id.slice(0, 8).toUpperCase(), referencia_enviada: !!v.referencia, reclamo: !!v.reclamo,
              ...(fila.estado === 'pendiente' ? { instrucciones: instrucciones(cfg, fila.metodo) } : {}),
            },
          }
        : {}),
    };
  }

  // ── Acreditar / revertir (único lugar donde se mueven Anclas por una recarga) ───────────────────────────────────────────
  async function acreditar(fila: fila_pedido, det: detalle_pedido, desde: estado_pedido[], extra?: Partial<NonNullable<detalle_pedido['ves']>>, ref_pago?: string): Promise<'acreditado' | 'ya' | 'estado_invalido'> {
    const u = fila.user_id;
    const nuevo: detalle_pedido = {
      ...det, ref_pago: ref_pago ?? det.ref_pago, pagado_ms: deps.ahora(),
      ...(det.ves && extra ? { ves: { ...det.ves, ...extra } } : {}),
    };
    for (let i = 0; i < max_reintentos_cas; i++) {
      const { version, estado } = await cargar_estado(art, u);
      const saldo = estado.s + det.anclas;
      const r = await almacen.pagar({
        id: fila.id, desde, version, saldo_cifrado: art.cripto.sellar_estado(u, { ...estado, s: saldo }),
        asiento: {
          origen: 'compra', reason: 'recarga', ref_idx: art.cripto.indice_ref(u, `rec:${fila.id}`),
          importe_cifrado: art.cripto.sellar_importe(u, det.anclas), saldo_cifrado: art.cripto.sellar_importe(u, saldo),
        },
        pago_idx: ref_pago ? cripto.indice_pago(u, ref_pago) : null,
        detalle_cifrado: cripto.sellar_pedido(u, nuevo),
      });
      if ('conflicto' in r) continue;
      if ('ok' in r) return 'acreditado';
      if ('ya' in r) return 'ya';
      if ('estado_invalido' in r) return 'estado_invalido';
      await almacen.alerta('asiento_inconsistente', fila.id);
      throw new ApiError('internal_error', 'No se pudo completar.');
    }
    throw new ApiError('conflict', 'Inténtalo de nuevo.');
  }

  async function revertir(fila: fila_pedido, det: detalle_pedido, nuevo: 'reembolsado' | 'contracargo'): Promise<'revertido' | 'ya' | 'estado_invalido'> {
    const u = fila.user_id;
    for (let i = 0; i < max_reintentos_cas; i++) {
      const { version, estado } = await cargar_estado(art, u);
      // Puede dejar el saldo NEGATIVO: es la deuda por Anclas ya gastadas; bloquea compras y recargas hasta cubrirse con las ganadas.
      const saldo = estado.s - det.anclas;
      const r = await almacen.revertir({
        id: fila.id, nuevo, version, saldo_cifrado: art.cripto.sellar_estado(u, { ...estado, s: saldo }),
        asiento: {
          origen: nuevo === 'reembolsado' ? 'reembolso' : 'ajuste', reason: nuevo === 'reembolsado' ? 'recarga_reembolso' : 'recarga_contracargo',
          ref_idx: art.cripto.indice_ref(u, `rev:${fila.id}`),
          importe_cifrado: art.cripto.sellar_importe(u, -det.anclas), saldo_cifrado: art.cripto.sellar_importe(u, saldo),
        },
        detalle_cifrado: cripto.sellar_pedido(u, det),
      });
      if ('conflicto' in r) continue;
      if ('ok' in r) return 'revertido';
      if ('ya' in r) return 'ya';
      if ('estado_invalido' in r) return 'estado_invalido';
      await almacen.alerta('asiento_inconsistente', fila.id);
      throw new ApiError('internal_error', 'No se pudo completar.');
    }
    throw new ApiError('conflict', 'Inténtalo de nuevo.');
  }

  /**
   * Lleva el pedido al estado REAL que informa la pasarela (consultada con las claves del servidor). Sirve igual para un aviso, para
   * el sondeo del cliente y para la conciliación; por eso un aviso fuera de orden o repetido no puede dejar un estado equivocado.
   */
  async function sincronizar(id: string, evento?: Parameters<pasarela['consultar']>[2]): Promise<accion_sync> {
    const inicial = await almacen.leer_pedido(id);
    if (!inicial) return 'desconocido';
    if (inicial.metodo !== 'stripe' && inicial.metodo !== 'paypal' && inicial.metodo !== 'simulada') return 'nada';
    const det = cripto.abrir_pedido(inicial.user_id, inicial.detalle_cifrado);
    if (!det.ref_externa) return 'nada';
    const pas = deps.obtener_pasarela(inicial.metodo);
    if (!pas) throw no_disponible();
    const c: consulta_pago = await pas.consultar(det.ref_externa, { pedido_id: inicial.id, monto_minor: det.usd_minor, moneda: det.moneda }, evento);

    if (c.inconsistente) {
      await almacen.marcar_revision(id, 'pago_inconsistente');
      return 'revision';
    }
    if (c.estado === 'pagado' || c.estado === 'reembolsado' || c.estado === 'contracargo') {
      // La pasarela debe confirmar exactamente lo que se pidió: mismo pedido, importe y moneda. Si no, no se acredita.
      if (c.pedido_id !== inicial.id || c.moneda !== det.moneda || c.monto_minor !== det.usd_minor) {
        await almacen.marcar_revision(id, 'importe_o_moneda_distintos');
        return 'revision';
      }
    }
    if (c.parcial) await almacen.alerta('reembolso_parcial', id);

    // El estado local puede cambiar entre la lectura y la escritura (otro aviso en paralelo): se reintenta contra el estado nuevo.
    for (let intento = 0; intento < 3; intento++) {
      const fila = (await almacen.leer_pedido(id)) as fila_pedido;
      const e = fila.estado;
      switch (c.estado) {
        case 'pagado':
          if (estados_acreditables.includes(e)) {
            const r = await acreditar(fila, det, estados_acreditables, undefined, c.ref_pago);
            if (r === 'estado_invalido') continue;
            return r === 'acreditado' ? 'acreditado' : 'nada';
          }
          if (e === 'reembolsado' || e === 'contracargo') await almacen.alerta('pagado_tras_reversion', id);
          return 'nada';
        case 'reembolsado':
        case 'contracargo': {
          if (e === 'pagado') {
            const r = await revertir(fila, det, c.estado);
            if (r === 'estado_invalido') continue;
            return r === 'revertido' ? 'revertido' : 'nada';
          }
          if (estados_acreditables.includes(e)) {
            // Reembolso o contracargo que llega ANTES de acreditar (fuera de orden): no hay nada que revertir y no se acredita.
            if (await almacen.cambiar_estado(id, c.estado, estados_acreditables)) return 'estado';
            continue;
          }
          return 'nada';
        }
        case 'fallido':
          return (await almacen.cambiar_estado(id, 'fallido', ['pendiente'])) ? 'estado' : 'nada';
        case 'expirado':
          return (await almacen.cambiar_estado(id, 'expirado', ['pendiente'])) ? 'estado' : 'nada';
        default:
          return 'nada';
      }
    }
    return 'nada';
  }

  // ── Antifraude: límites por usuario ────────────────────────────────────────────────────────────────────────────────────
  async function comprobar_limites(cfg: config_recargas, user_id: string, metodo: metodo_publico, usd_minor: number, ahora: number, recientes: Awaited<ReturnType<almacen_recargas['leer_recientes']>>): Promise<void> {
    const ves = es_metodo_ves(metodo);
    const l = cfg.limites;
    const desde_dia = ahora - dia_ms;
    const desde_mes = ahora - 30 * dia_ms;
    const abrir = (r: (typeof recientes)[number]) => cripto.abrir_pedido(user_id, r.detalle_cifrado);
    const cuentan = (r: (typeof recientes)[number]) => r.estado === 'pendiente' || r.estado === 'por_verificar' || r.estado === 'pagado';
    const t = (r: (typeof recientes)[number]) => Date.parse(r.creado_at);

    const dia = recientes.filter((r) => t(r) >= desde_dia && cuentan(r));
    const mes = recientes.filter((r) => t(r) >= desde_mes && cuentan(r));
    if (dia.length >= l.dia_n) throw limite(3600);
    if (dia.reduce((s, r) => s + abrir(r).usd_minor, 0) + usd_minor > l.dia_usd_cents) throw limite(3600);
    if (mes.reduce((s, r) => s + abrir(r).usd_minor, 0) + usd_minor > l.mes_usd_cents) throw limite(86_400);
    if (ves) {
      const v_dia = recientes.filter((r) => t(r) >= desde_dia && es_metodo_ves(r.metodo));
      if (v_dia.length >= l.ves_dia_n) throw limite(3600);
      if (v_dia.filter(cuentan).reduce((s, r) => s + abrir(r).usd_minor, 0) + usd_minor > l.ves_dia_usd_cents) throw limite(3600);
      if (recientes.filter((r) => r.estado === 'por_verificar').length >= l.ves_por_verificar_max) throw limite(3600);
    }
  }

  // ── Handlers ───────────────────────────────────────────────────────────────────────────────────────────────────────────
  const gateways = ['stripe', 'paypal'] as const;

  function crear_webhook(id: (typeof gateways)[number]) {
    return crear_handler({
      metodos: ['POST'],
      autenticar: false,
      async ejecutar(ctx) {
        const cfg = config();
        // Los avisos de cobros ya hechos se procesan aunque `RECARGAS` esté apagado (reembolsos y pagos pendientes); basta con que la
        // pasarela tenga sus claves completas.
        const ok = id === 'stripe' ? stripe_configurado(cfg) : paypal_configurado(cfg);
        const pas = ok ? deps.obtener_pasarela(id) : null;
        if (!pas) throw no_disponible();
        const crudo = (ctx.req as peticion_api).rawBody;
        if (typeof crudo !== 'string' || crudo.length === 0 || crudo.length > 1_000_000) throw new ApiError('invalid_request', 'Cuerpo no válido.');
        const ahora = deps.ahora();
        const evento = await pas.verificar_webhook(ctx.req.headers, crudo, ahora); // 401 firma_invalida si no es auténtico
        if (!evento) return { received: true, ignorado: true };
        const pedido_id = await pas.resolver_pedido(evento);
        const fila = pedido_id && regex_uuid.test(pedido_id) ? await almacen.leer_pedido(pedido_id.toLowerCase()) : null;
        if (!fila || fila.metodo !== id) {
          await almacen.alerta('evento_sin_pedido', null);
          return { received: true };
        }
        const idx = cripto.indice_evento(fila.user_id, `${id}:${evento.id}`);
        if (await almacen.evento_existe(fila.user_id, idx)) return { received: true, duplicado: true };
        await sincronizar(fila.id, evento); // si la pasarela falla, lanza 5xx y la pasarela reintenta
        await almacen.registrar_evento({ id: fila.id, user_id: fila.user_id, tipo: evento.tipo.slice(0, 60), evento_idx: idx });
        return { received: true };
      },
    });
  }

  return {
    sincronizar,

    /** GET recarga_paquetes → métodos disponibles, paquetes y, si aplica, precios en bolívares. */
    paquetes: crear_handler({
      metodos: ['GET'],
      async ejecutar(ctx) {
        leer_sin_cuerpo(undefined, ctx.query);
        const cfg = config();
        requerir_activas(cfg);
        const { metodos, ves } = await metodos_disponibles(cfg);
        if (metodos.length === 0) throw no_disponible();
        const paquetes = await almacen.leer_paquetes();
        const cuerpo: Record<string, unknown> = {
          terminos: version_terminos,
          moneda: 'USD',
          metodos,
          paquetes: paquetes.map((p) => ({ id: p.id, anclas: p.anclas, bonus_pct: p.bonus_pct, usd_minor: p.usd_cents })),
          limites: { dia: cfg.limites.dia_n, dia_usd_minor: cfg.limites.dia_usd_cents },
        };
        if (ves && metodos.some(es_metodo_ves)) {
          cuerpo.ves = {
            tasa: texto_tasa(ves.tasa_micro), tasa_at: iso(ves.ts), vigencia_min: cfg.ves.vigencia_min,
            precios: Object.fromEntries(paquetes.map((p) => [p.id, convertir_usd_a_ves_minor(p.usd_cents, ves.tasa_micro, margen_bps(cfg))])),
          };
        }
        return cuerpo;
      },
    }),

    /** POST recarga_crear { paquete_id, metodo, idem_key, terminos? } → pedido y URL de pago o instrucciones en bolívares. */
    crear: crear_handler({
      metodos: ['POST'],
      async ejecutar(ctx) {
        const { paquete_id, metodo, idem_key, terminos } = leer_crear(ctx.body);
        const cfg = config();
        requerir_activas(cfg);
        const ahora = deps.ahora();
        const u = ctx.user_id;
        if (!metodo_habilitado(cfg, metodo)) throw no_disponible();

        await almacen.expirar(ahora);
        const idem_idx = cripto.indice_idem(u, idem_key);
        const recientes = await almacen.leer_recientes(u, ahora - 365 * dia_ms, 300);
        const previa = recientes.find((r) => r.idem_idx === idem_idx);
        if (previa) {
          // Mismo intento repetido (doble clic, respuesta perdida): se devuelve el pedido de siempre, sin cobrar ni contar otra vez.
          const { fila, det } = await pedido_propio(u, previa.id);
          return { ...vista_pedido(cfg, fila, det, ahora), replay: true };
        }

        const paquete = (await almacen.leer_paquetes()).find((p: paquete_recarga) => p.id === paquete_id);
        if (!paquete) throw new ApiError('not_found', 'Paquete no encontrado.');

        // Términos de compra vigentes (se guarda solo versión y fecha).
        if (!(await almacen.tiene_terminos(u, version_terminos))) {
          if (terminos !== version_terminos) throw new ApiError('terms_required', 'Debes aceptar los términos de compra.');
          await almacen.aceptar_terminos(u, version_terminos);
        }
        // Deuda por reembolsos o contracargos anteriores, bloqueo por reincidencia y antigüedad de la cuenta.
        const { estado: monedero } = await cargar_estado(art, u);
        if (monedero.s < 0) throw new ApiError('deuda_pendiente', 'Tienes un saldo pendiente.');
        if (recientes.filter((r) => r.estado === 'contracargo').length >= 2) throw new ApiError('recargas_bloqueadas', 'Recargas bloqueadas para revisión.');
        if (cfg.limites.antiguedad_h > 0 && !recientes.some((r) => r.estado === 'pagado') && (await almacen.antiguedad_h(u)) < cfg.limites.antiguedad_h) {
          throw new ApiError('account_too_new', 'Tu cuenta es muy reciente para recargar.');
        }
        await comprobar_limites(cfg, u, metodo, paquete.usd_cents, ahora, recientes);

        const id = deps.uuid();
        const det: detalle_pedido = { paquete_id: paquete.id, anclas: paquete.anclas, usd_minor: paquete.usd_cents, moneda: 'USD' };
        let expira_ms = ahora + vigencia_pedido_ms;
        if (es_metodo_ves(metodo)) {
          // Cotización BLOQUEADA: tasa, importe en VES y vigencia quedan fijados en el pedido y no se recalculan jamás.
          const tasa = await deps.tasa.obtener();
          const bps = margen_bps(cfg);
          expira_ms = ahora + cfg.ves.vigencia_min * 60_000;
          det.ves = {
            ves_minor: convertir_usd_a_ves_minor(paquete.usd_cents, tasa.tasa_micro, bps), tasa_micro: tasa.tasa_micro, tasa_ts: tasa.ts,
            margen_bps: bps, vence_ms: expira_ms,
          };
        }
        const creado = await almacen.crear_pedido({ id, user_id: u, metodo, idem_idx, creado_ms: ahora, expira_ms, detalle_cifrado: cripto.sellar_pedido(u, det) });
        if ('replay' in creado) {
          const { fila, det: d } = await pedido_propio(u, creado.id);
          return { ...vista_pedido(cfg, fila, d, ahora), replay: true };
        }

        if (!es_metodo_ves(metodo)) {
          const pas = deps.obtener_pasarela(metodo as 'stripe' | 'paypal');
          if (!pas || !cfg.url_base) throw no_disponible();
          let co: { ref_externa: string; url: string };
          try {
            const retorno = `${cfg.url_base}/?recarga=${id}`;
            co = await pas.crear_checkout({ pedido_id: id, anclas: det.anclas, monto_minor: det.usd_minor, moneda: 'USD', expira_ms, url_exito: retorno, url_cancelacion: retorno });
          } catch (e) {
            await almacen.cambiar_estado(id, 'fallido', ['pendiente']);
            throw e instanceof ApiError ? e : new ApiError('pasarela_error', 'La pasarela no respondió.');
          }
          det.ref_externa = co.ref_externa;
          det.url = co.url;
          await almacen.actualizar_detalle({ id, user_id: u, detalle_cifrado: cripto.sellar_pedido(u, det), ref_idx: cripto.indice_pasarela(u, co.ref_externa) });
        }
        const { fila, det: d } = await pedido_propio(u, id);
        return { ...vista_pedido(cfg, fila, d, ahora), replay: false };
      },
    }),

    /** GET recarga_estado?ref → estado del pedido propio. Puede consultar a la pasarela (nunca acepta el aviso del cliente). */
    estado: crear_handler({
      metodos: ['GET'],
      async ejecutar(ctx) {
        const ref = leer_ref_query(ctx.query);
        const cfg = config();
        const ahora = deps.ahora();
        let { fila, det } = await pedido_propio(ctx.user_id, ref);
        // Si el aviso tarda, el servidor consulta él mismo a la pasarela (mismo camino que el webhook).
        if (fila.estado === 'pendiente' && (fila.metodo === 'stripe' || fila.metodo === 'paypal') && ahora - Date.parse(fila.creado_at) >= 10_000) {
          try {
            if (await sincronizar(fila.id).then((a) => a !== 'nada' && a !== 'desconocido')) ({ fila, det } = await pedido_propio(ctx.user_id, ref));
          } catch {
            /* sin conexión con la pasarela: se informa el estado guardado */
          }
        }
        return vista_pedido(cfg, fila, det, ahora);
      },
    }),

    /** POST recarga_ves_referencia { ref, referencia, fecha } → el pedido pasa a por_verificar. */
    ves_referencia: crear_handler({
      metodos: ['POST'],
      async ejecutar(ctx) {
        const b = leer_ves_referencia(ctx.body);
        const cfg = config();
        requerir_activas(cfg);
        if (!cfg.ves.activo) throw no_disponible();
        const ahora = deps.ahora();
        const u = ctx.user_id;
        const { fila, det } = await pedido_propio(u, b.ref);
        if (!es_metodo_ves(fila.metodo) || !det.ves) throw new ApiError('estado_invalido', 'Este pedido no admite referencia.');
        if (fila.estado !== 'pendiente' && fila.estado !== 'expirado') throw new ApiError('estado_invalido', 'Este pedido ya no admite referencia.');
        const referencia = normalizar_referencia(b.referencia);
        if (!referencia || !fecha_de_pago_valida(b.fecha, ahora, Date.parse(fila.creado_at))) throw new ApiError('invalid_request', 'Petición no válida.');

        // Dentro de la vigencia de la cotización: normal. Pasada la vigencia: solo como reclamo (con aviso) durante `reclamo_h`.
        const reclamo = ahora > det.ves.vence_ms;
        if (reclamo && ahora > det.ves.vence_ms + cfg.ves.reclamo_h * 3_600_000) throw new ApiError('cotizacion_vencida', 'La cotización venció. Crea un pedido nuevo.');
        const recientes = await almacen.leer_recientes(u, ahora - 30 * dia_ms, 300);
        if (recientes.filter((r) => r.estado === 'por_verificar').length >= cfg.limites.ves_por_verificar_max) throw limite(3600);

        const nuevo: detalle_pedido = { ...det, ves: { ...det.ves, referencia, fecha: b.fecha as string, enviado_ms: ahora, reclamo } };
        const r = await almacen.ves_enviar_ref({
          id: fila.id, user_id: u, ref_idx: cripto.indice_banco(`${fila.metodo}|${referencia}`), detalle_cifrado: cripto.sellar_pedido(u, nuevo),
          expira_ms: ahora + cfg.ves.verificacion_h * 3_600_000, desde: ['pendiente', 'expirado'],
        });
        if ('error' in r) {
          if (r.error === 'referencia_duplicada') {
            await almacen.alerta('referencia_duplicada', fila.id);
            throw new ApiError('referencia_duplicada', 'Esa referencia ya fue usada.');
          }
          throw new ApiError('estado_invalido', 'Este pedido ya no admite referencia.');
        }
        // Verificador bancario opcional (API bancaria futura): si encuentra el movimiento con monto suficiente, acredita solo.
        if (deps.verificador) {
          try {
            const m = await deps.verificador.verificar({ metodo: fila.metodo as 'pago_movil' | 'transferencia', referencia, fecha: b.fecha as string });
            if (m.encontrado && m.monto_minor !== undefined && monto_cubre_cotizacion(m.monto_minor, det.ves.ves_minor, cfg.ves.tolerancia_pct)) {
              const actual = (await almacen.leer_pedido(fila.id)) as fila_pedido;
              await acreditar(actual, nuevo, ['por_verificar'], { recibido_minor: m.monto_minor });
            }
          } catch {
            /* el verificador falló: queda por verificar a mano */
          }
        }
        const fresca = await pedido_propio(u, fila.id);
        return { ...vista_pedido(cfg, fresca.fila, fresca.det, ahora), ...(reclamo ? { aviso: 'reclamo' } : {}) };
      },
    }),

    /** GET recarga_recibos → últimos pedidos propios (descifrados solo para su dueño). */
    recibos: crear_handler({
      metodos: ['GET'],
      async ejecutar(ctx) {
        leer_sin_cuerpo(undefined, ctx.query);
        const ahora = deps.ahora();
        const filas = await almacen.leer_recientes(ctx.user_id, ahora - 365 * dia_ms, 20);
        return {
          recibos: filas.map((f) => {
            const d = cripto.abrir_pedido(ctx.user_id, f.detalle_cifrado);
            const vencido = (f.estado === 'pendiente' || f.estado === 'por_verificar') && Date.parse(f.expira_at) <= ahora;
            return {
              ref: f.id, fecha: f.creado_at, metodo: f.metodo, estado: vencido ? 'expirado' : f.estado, paquete_id: d.paquete_id, anclas: d.anclas,
              usd_minor: d.usd_minor, ...(d.ves ? { ves_minor: d.ves.ves_minor } : {}),
            };
          }),
        };
      },
    }),

    webhook_stripe: crear_webhook('stripe'),
    webhook_paypal: crear_webhook('paypal'),

    /** GET ves_pendientes (solo dueño, `Authorization: Bearer RECARGAS_ADMIN_SECRET`) → pedidos por verificar sin identidad del usuario. */
    ves_pendientes: crear_handler({
      metodos: ['GET'],
      autenticar: false,
      async ejecutar(ctx) {
        const cfg = config();
        if (!secreto_valido(ctx.req.headers.authorization, cfg.admin_secret)) throw new ApiError('admin_no_autorizado', 'No autorizado.');
        const filas = await almacen.leer_por_estado('por_verificar', 100);
        return {
          pedidos: filas.map((f) => {
            const d = cripto.abrir_pedido(f.user_id, f.detalle_cifrado);
            return {
              ref: f.id, codigo: f.id.slice(0, 8).toUpperCase(), metodo: f.metodo, creado_at: f.creado_at, usd_minor: d.usd_minor,
              ves_minor: d.ves?.ves_minor ?? null, referencia: d.ves?.referencia ?? null, fecha: d.ves?.fecha ?? null, reclamo: !!d.ves?.reclamo,
            };
          }),
        };
      },
    }),

    /** POST ves_resolver { ref, decision, monto_ves? } (solo dueño): confirma (acredita una sola vez) o rechaza. */
    ves_resolver: crear_handler({
      metodos: ['POST'],
      autenticar: false,
      async ejecutar(ctx) {
        const cfg = config();
        if (!secreto_valido(ctx.req.headers.authorization, cfg.admin_secret)) throw new ApiError('admin_no_autorizado', 'No autorizado.');
        const b = leer_resolver(ctx.body);
        const fila = await almacen.leer_pedido(b.ref);
        if (!fila || !es_metodo_ves(fila.metodo)) throw no_encontrado();
        const det = cripto.abrir_pedido(fila.user_id, fila.detalle_cifrado);
        if (b.decision === 'rechazar') {
          if (fila.estado === 'rechazado') return { ref: fila.id, estado: 'rechazado', ya: true };
          if (!(await almacen.cambiar_estado(fila.id, 'rechazado', ['por_verificar']))) throw new ApiError('estado_invalido', 'El pedido no está por verificar.');
          return { ref: fila.id, estado: 'rechazado', ya: false };
        }
        if (fila.estado === 'pagado') return { ref: fila.id, estado: 'pagado', ya: true }; // confirmar dos veces no acredita dos veces
        if (fila.estado !== 'por_verificar' || !det.ves) throw new ApiError('estado_invalido', 'El pedido no está por verificar.');
        const recibido = parsear_monto_ves(b.monto_ves);
        if (recibido === null) throw new ApiError('invalid_request', 'Petición no válida.');
        if (!monto_cubre_cotizacion(recibido, det.ves.ves_minor, cfg.ves.tolerancia_pct)) throw new ApiError('monto_insuficiente', 'El monto recibido no cubre la cotización.');
        const r = await acreditar(fila, det, ['por_verificar'], { recibido_minor: recibido });
        if (r === 'estado_invalido') throw new ApiError('estado_invalido', 'El pedido no está por verificar.');
        return { ref: fila.id, estado: 'pagado', ya: r === 'ya' };
      },
    }),

    /** GET|POST recarga_conciliar (cron diario de Vercel con `Authorization: Bearer CRON_SECRET`). */
    conciliar: crear_handler({
      metodos: ['GET', 'POST'],
      autenticar: false,
      async ejecutar(ctx) {
        const cfg = config();
        if (!secreto_valido(ctx.req.headers.authorization, cfg.cron_secret)) throw new ApiError('admin_no_autorizado', 'No autorizado.');
        return conciliar(cfg);
      },
    }),
  };

  // ── Conciliación diaria ────────────────────────────────────────────────────────────────────────────────────────────────
  async function conciliar(cfg: config_recargas) {
    const inicio = Date.now();
    const presupuesto_ms = 7_000; // la función de Vercel dura 10 s
    const r = { expirados: 0, consultados: 0, acreditados: 0, revertidos: 0, estados: 0, revision: 0, errores: 0, alertas: 0, sin_asiento: 0, saldos_revisados: 0, incompleta: false };
    const ahora = deps.ahora();
    r.expirados = await almacen.expirar(ahora);
    const filas = await almacen.leer_para_conciliar(ahora - 7 * dia_ms, ahora - 2 * dia_ms, 120);
    const usuarios = new Set<string>();

    for (const f of filas) {
      if (f.estado === 'pagado') {
        usuarios.add(f.user_id);
        if (!(await almacen.asiento_existe(f.user_id, 'recarga', art.cripto.indice_ref(f.user_id, `rec:${f.id}`)))) {
          await almacen.alerta('pagado_sin_asiento', f.id);
          r.sin_asiento++;
        }
      }
      if (f.metodo === 'pago_movil' || f.metodo === 'transferencia') continue; // sin pasarela: los confirma el dueño
      if (Date.now() - inicio > presupuesto_ms) {
        r.incompleta = true;
        continue;
      }
      try {
        r.consultados++;
        const a = await sincronizar(f.id);
        if (a === 'acreditado') r.acreditados++;
        else if (a === 'revertido') r.revertidos++;
        else if (a === 'estado') r.estados++;
        else if (a === 'revision') r.revision++;
      } catch {
        r.errores++; // un fallo de la pasarela no detiene la conciliación
      }
    }

    // Pagos de la pasarela sin pedido nuestro (o aprobados sin acreditar): se avisa; el pedido propio ya se sincronizó arriba.
    for (const id of ['stripe', 'paypal'] as const) {
      const pas = (id === 'stripe' ? stripe_configurado(cfg) : paypal_configurado(cfg)) ? deps.obtener_pasarela(id) : null;
      if (!pas?.listar_recientes || Date.now() - inicio > presupuesto_ms) continue;
      try {
        for (const p of await pas.listar_recientes(ahora - 2 * dia_ms)) {
          if (p.estado !== 'pagado') continue;
          const fila = p.pedido_id && regex_uuid.test(p.pedido_id) ? await almacen.leer_pedido(p.pedido_id.toLowerCase()) : null;
          if (!fila) {
            await almacen.alerta('pago_sin_pedido', null);
            r.alertas++;
          } else if (estados_acreditables.includes(fila.estado)) {
            const a = await sincronizar(fila.id);
            if (a === 'acreditado') r.acreditados++;
          }
        }
      } catch {
        r.errores++;
      }
    }

    // Saldo vs libro de los usuarios con recargas recientes: solo se avisa, no se corrige.
    for (const u of usuarios) {
      if (Date.now() - inicio > presupuesto_ms) {
        r.incompleta = true;
        break;
      }
      try {
        let suma = 0;
        let antes: number | null = null;
        let completo = false;
        for (let pagina = 0; pagina < 10; pagina++) {
          const filas_libro = await art.almacen.leer_historial(u, antes, 50);
          for (const l of filas_libro) suma += art.cripto.abrir_importe(u, l.importe_cifrado);
          if (filas_libro.length < 50) {
            completo = true;
            break;
          }
          antes = filas_libro[filas_libro.length - 1].id;
        }
        if (!completo) continue;
        r.saldos_revisados++;
        if ((await cargar_estado(art, u)).estado.s !== suma) {
          await almacen.alerta('saldo_no_cuadra', null);
          r.alertas++;
        }
      } catch {
        r.errores++;
      }
    }
    return r;
  }
}

export type handlers_recargas = ReturnType<typeof crear_handlers_recargas>;
