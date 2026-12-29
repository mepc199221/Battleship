import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  config_sondeo, crear_recarga, enviar_referencia_ves, get_recarga_estado, get_recibos, limpiar_retorno_recarga, mensaje_error_recarga, navegacion, texto_dinero,
} from './recargas_api';
import { nueva_idem_key } from './artefactos_api';
import { estados_recarga, metodos_texto, nombre_paquete, t_recarga as t, texto_anclas } from './textos';
import type { metodo_recarga, recarga_paquetes_respuesta, recarga_pedido, recibo_recarga } from './types';
import { metodos_ves } from './types';

export interface recargar_tab_props {
  info: recarga_paquetes_respuesta;
  saldo: number | null;
  /** Referencia opaca de retorno del checkout (`?recarga=`): abre directo el estado de ese pedido. */
  ref_inicial?: string | null;
  /** Se llama una vez cuando un pedido pasa a pagado (la página recarga el saldo). */
  on_credited: () => void;
}

const hora = (iso: string) => new Date(iso).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
const mmss = (ms: number) => `${Math.floor(Math.max(ms, 0) / 60_000)}:${String(Math.floor((Math.max(ms, 0) % 60_000) / 1000)).padStart(2, '0')}`;
const hoy_iso = () => new Date().toISOString().slice(0, 10);

/** Leer los borradores legales solo cuando se piden (no pesan en el paquete principal). */
const cargar_legal = () =>
  Promise.all([
    import('../../../docs/legal/TERMINOS_COMPRA.md?raw'),
    import('../../../docs/legal/POLITICA_REEMBOLSOS.md?raw'),
    import('../../../docs/legal/PRIVACIDAD_PAGOS.md?raw'),
  ]).then(([a, b, c]) => ({ terminos: a.default, reembolsos: b.default, privacidad: c.default }));

function Legal() {
  const [abierto, set_abierto] = useState(false);
  const [textos, set_textos] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    if (abierto && !textos) void cargar_legal().then(set_textos).catch(() => set_textos({ terminos: '', reembolsos: '', privacidad: '' }));
  }, [abierto, textos]);
  return (
    <details data-testid="recarga-legal" className="panel p-3 text-sm" onToggle={(e) => set_abierto((e.currentTarget as HTMLDetailsElement).open)}>
      <summary className="min-h-11 cursor-pointer py-2 text-radar-200 underline underline-offset-4">{t.ver_legal}</summary>
      {abierto && !textos && <p role="status">{t.cargando_legal}</p>}
      {textos && (Object.keys(t.legal_titulos) as (keyof typeof t.legal_titulos)[]).map((k) => (
        <section key={k} aria-label={t.legal_titulos[k]} className="mt-2">
          <h4 className="font-bold text-radar-200">{t.legal_titulos[k]}</h4>
          <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-words text-xs text-radar-300">{textos[k]}</pre>
        </section>
      ))}
    </details>
  );
}

function Pedido({ inicial, on_credited, on_nuevo }: { inicial: recarga_pedido; on_credited: () => void; on_nuevo: () => void }) {
  const [p, set_p] = useState(inicial);
  const [ahora, set_ahora] = useState(() => Date.now());
  const [referencia, set_referencia] = useState('');
  const [fecha, set_fecha] = useState(hoy_iso);
  const [ocupado, set_ocupado] = useState(false);
  const [error, set_error] = useState<string | null>(null);
  const [aviso, set_aviso] = useState(inicial.aviso === 'reclamo');
  const acreditado = useRef(false);
  const es_ves = (metodos_ves as readonly string[]).includes(p.metodo);

  // Sondeo corto del estado (el servidor es quien lo sabe; el cliente jamás avisa que pagó).
  useEffect(() => {
    if (p.estado !== 'pendiente' && p.estado !== 'por_verificar') return;
    if (es_ves && p.estado === 'pendiente') return;
    let intentos = 0;
    const id = setInterval(() => {
      if (++intentos > config_sondeo.max_intentos) return clearInterval(id);
      get_recarga_estado(p.ref).then((n) => set_p((a) => (a.estado === n.estado && a.ves?.referencia_enviada === n.ves?.referencia_enviada ? a : { ...a, ...n }))).catch(() => undefined);
    }, es_ves ? config_sondeo.ves_ms : config_sondeo.usd_ms);
    return () => clearInterval(id);
  }, [p.ref, p.estado, es_ves]);

  useEffect(() => {
    if (p.estado === 'pagado' && !acreditado.current) {
      acreditado.current = true;
      on_credited();
    }
  }, [p.estado, on_credited]);

  // Cuenta regresiva de la cotización (solo bolívares sin referencia enviada).
  const cuenta = es_ves && p.estado === 'pendiente';
  useEffect(() => {
    if (!cuenta) return;
    const id = setInterval(() => set_ahora(Date.now()), 1000);
    return () => clearInterval(id);
  }, [cuenta]);

  const restante = p.ves ? Date.parse(p.ves.vence_at) - ahora : 0;
  const vencida = cuenta && restante <= 0;
  const e = estados_recarga[vencida ? 'expirado' : p.estado] ?? estados_recarga.pendiente;

  async function enviar(ev: React.FormEvent) {
    ev.preventDefault();
    set_ocupado(true);
    set_error(null);
    try {
      const r = await enviar_referencia_ves(p.ref, referencia, fecha);
      set_p(r);
      set_aviso(r.aviso === 'reclamo');
    } catch (x) {
      set_error(mensaje_error_recarga(x));
    } finally {
      set_ocupado(false);
    }
  }

  async function actualizar() {
    set_error(null);
    try {
      set_p(await get_recarga_estado(p.ref));
    } catch (x) {
      set_error(mensaje_error_recarga(x));
    }
  }

  const campo = 'min-h-11 w-full rounded border border-radar-600 bg-radar-950 p-2 text-radar-200';
  const nombre = metodos_texto[p.metodo]?.nombre ?? '';
  return (
    <section data-testid="recarga-pedido" data-estado={vencida ? 'expirado' : p.estado} aria-labelledby="recarga-pedido-titulo" className="panel space-y-3 p-3">
      <h3 id="recarga-pedido-titulo" className="text-base font-bold text-radar-200">
        {t.resumen_linea(nombre_paquete(p.paquete_id), p.anclas)} · {nombre}
      </h3>
      {p.ves && <p className="text-xs text-radar-400">{t.ref_pedido(p.ves.codigo)}</p>}

      <div role="status" aria-live="polite" data-testid="recarga-estado" className="rounded border border-radar-600 p-2 text-sm">
        <b className="text-amber-300">{e.titulo}</b>
        <p className="text-radar-300">{p.estado === 'pagado' ? t.acreditado(p.anclas) : e.detalle}</p>
      </div>

      {es_ves && p.ves && (p.estado === 'pendiente' || p.estado === 'expirado') && (
        <>
          <div className="space-y-1 text-sm">
            <p>
              {t.monto_ves}: <b data-testid="recarga-monto-ves" className="text-lg text-amber-300">{texto_dinero(p.ves.ves_minor, 'Bs.')}</b>
            </p>
            <p className="text-xs text-radar-400" data-testid="recarga-equivale">
              {t.equivale(texto_dinero(p.usd_minor, 'US$'))} · {t.tasa(p.ves.tasa, hora(p.ves.tasa_at))}
            </p>
            {cuenta && (
              <p>
                {t.vigencia}:{' '}
                <b role="timer" aria-live="off" data-testid="recarga-cuenta" className="tabular-nums text-amber-300">
                  {mmss(restante)}
                </b>
              </p>
            )}
            {vencida && (
              <p role="alert" data-testid="recarga-vencida" className="text-alert-400">
                {t.vencida_reclamo}
              </p>
            )}
          </div>
          {p.ves.instrucciones && (
            <dl data-testid="recarga-instrucciones" className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded border border-radar-600 p-2 text-sm">
              <dt className="text-radar-400">{t.datos_cobro}</dt>
              <dd />
              {Object.entries(p.ves.instrucciones).map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-radar-400">{t.campos[k] ?? k}</dt>
                  <dd className="break-all text-radar-100">{v}</dd>
                </div>
              ))}
              <dt className="text-radar-400">{t.codigo}</dt>
              <dd data-testid="recarga-codigo" className="font-mono text-amber-300">{p.ves.codigo}</dd>
            </dl>
          )}
          <p className="text-xs text-radar-400">{t.codigo_ayuda}</p>
          <form onSubmit={(ev) => void enviar(ev)} aria-label={t.form_titulo} className="space-y-2">
            <h4 className="font-bold text-radar-200">{t.form_titulo}</h4>
            <label className="block text-xs text-radar-400">
              {t.referencia}
              <input data-testid="recarga-referencia" className={campo} value={referencia} onChange={(x) => set_referencia(x.target.value)} maxLength={30} autoComplete="off" inputMode="text" required />
            </label>
            <label className="block text-xs text-radar-400">
              {t.fecha}
              <input data-testid="recarga-fecha" type="date" className={campo} value={fecha} max={hoy_iso()} onChange={(x) => set_fecha(x.target.value)} required />
            </label>
            <button type="submit" data-testid="recarga-enviar-ref" className="btn btn-primary min-h-11 w-full" disabled={ocupado || referencia.trim().length < 4}>
              {ocupado ? t.enviando : t.enviar_ref}
            </button>
          </form>
        </>
      )}

      {aviso && p.estado === 'por_verificar' && (
        <p data-testid="recarga-reclamo" className="text-sm text-amber-300">
          {t.reclamo_aviso}
        </p>
      )}
      {error && (
        <p role="alert" data-testid="recarga-error" className="text-sm text-alert-400">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {(p.estado === 'pendiente' || p.estado === 'por_verificar') && !es_ves && (
          <button type="button" data-testid="recarga-actualizar" className="btn min-h-11" onClick={() => void actualizar()}>
            {t.verificar_estado}
          </button>
        )}
        {p.estado === 'por_verificar' && (
          <button type="button" data-testid="recarga-actualizar" className="btn min-h-11" onClick={() => void actualizar()}>
            {t.verificar_estado}
          </button>
        )}
        {(p.estado !== 'pendiente' && p.estado !== 'por_verificar') || vencida ? (
          <button type="button" data-testid="recarga-nueva" className="btn btn-primary min-h-11" onClick={on_nuevo}>
            {vencida ? t.crear_otro : t.nueva_recarga}
          </button>
        ) : (
          <button type="button" data-testid="recarga-volver" className="btn min-h-11" onClick={on_nuevo}>
            {t.nueva_recarga}
          </button>
        )}
      </div>
    </section>
  );
}

export default function RecargarTab({ info, saldo, ref_inicial, on_credited }: recargar_tab_props) {
  const hay_ves = !!info.ves && info.metodos.some((m) => metodos_ves.includes(m));
  const [moneda, set_moneda] = useState<'USD' | 'VES'>('USD');
  const metodos_moneda = useMemo(() => info.metodos.filter((m) => metodos_texto[m]?.grupo === moneda), [info.metodos, moneda]);
  const [metodo, set_metodo] = useState<metodo_recarga | null>(null);
  const [paquete_id, set_paquete] = useState<string | null>(null);
  const [acepto, set_acepto] = useState(false);
  const [ocupado, set_ocupado] = useState(false);
  const [error, set_error] = useState<string | null>(null);
  const [pedido, set_pedido] = useState<recarga_pedido | null>(null);
  const [recibos, set_recibos] = useState<recibo_recarga[] | null>(null);
  const [redirigiendo, set_redirigiendo] = useState(false);
  const idem = useRef<{ clave: string; para: string } | null>(null);
  const retorno = useRef(ref_inicial ?? null);

  const metodo_efectivo = metodo && metodos_moneda.includes(metodo) ? metodo : metodos_moneda[0] ?? null;
  const paquete = info.paquetes.find((p) => p.id === paquete_id) ?? null;
  const es_ves = moneda === 'VES';
  const ves_minor = paquete && info.ves ? info.ves.precios[paquete.id] : undefined;

  const cargar_recibos = useCallback(() => {
    get_recibos().then((r) => set_recibos(r.recibos)).catch(() => set_recibos([]));
  }, []);
  useEffect(cargar_recibos, [cargar_recibos]);

  // Retorno del checkout: se abre directo el estado de ese pedido y se limpia la URL.
  useEffect(() => {
    const r = retorno.current;
    if (!r) return;
    retorno.current = null;
    limpiar_retorno_recarga();
    get_recarga_estado(r).then(set_pedido).catch((e) => set_error(mensaje_error_recarga(e)));
  }, []);

  const credito = useCallback(() => {
    on_credited();
    cargar_recibos();
  }, [on_credited, cargar_recibos]);

  async function pagar() {
    if (!paquete || !metodo_efectivo || !acepto) return;
    set_ocupado(true);
    set_error(null);
    // Una clave por intento: reintentar con la misma (doble clic, respuesta perdida) no crea otro pedido.
    const huella = `${paquete.id}|${metodo_efectivo}`;
    if (!idem.current || idem.current.para !== huella) idem.current = { clave: nueva_idem_key(), para: huella };
    try {
      const r = await crear_recarga(paquete.id, metodo_efectivo, idem.current.clave, info.terminos);
      idem.current = null;
      if (r.url && (r.metodo === 'stripe' || r.metodo === 'paypal')) {
        set_redirigiendo(true);
        navegacion.ir(r.url);
        return;
      }
      set_pedido(r);
      cargar_recibos();
    } catch (e) {
      set_error(mensaje_error_recarga(e));
    } finally {
      set_ocupado(false);
    }
  }

  const nuevo = () => {
    set_pedido(null);
    set_error(null);
    set_redirigiendo(false);
  };

  const radio = 'flex min-h-11 cursor-pointer items-center gap-2 rounded border border-radar-600 p-2 text-sm';
  return (
    <div data-testid="recargar" className="space-y-3">
      <header className="panel p-3">
        <h3 className="text-base font-bold text-radar-200">{t.titulo}</h3>
        <p className="text-xs text-radar-400">{t.intro}</p>
        {saldo !== null && saldo < 0 && (
          <p role="alert" data-testid="recarga-deuda" className="mt-2 text-sm text-alert-400">
            {t.deuda}
          </p>
        )}
      </header>

      {pedido ? (
        <Pedido key={pedido.ref} inicial={pedido} on_credited={credito} on_nuevo={nuevo} />
      ) : (
        <>
          <fieldset className="panel space-y-2 p-3">
            <legend className="px-1 text-xs text-radar-400">{t.moneda}</legend>
            <div role="radiogroup" aria-label={t.moneda} className="grid grid-cols-2 gap-2">
              {(['USD', ...(hay_ves ? ['VES'] : [])] as ('USD' | 'VES')[]).map((m) => (
                <label key={m} className={`${radio} ${moneda === m ? 'border-amber-400 text-amber-300' : ''}`}>
                  <input type="radio" name="recarga-moneda" data-testid={`recarga-moneda-${m.toLowerCase()}`} className="h-5 w-5" checked={moneda === m} onChange={() => { set_moneda(m); set_metodo(null); }} />
                  {m === 'USD' ? t.usd : t.ves}
                </label>
              ))}
            </div>
            <div role="radiogroup" aria-label={t.metodo} className="grid gap-2 sm:grid-cols-2">
              {metodos_moneda.map((m) => (
                <label key={m} className={`${radio} ${metodo_efectivo === m ? 'border-amber-400 text-amber-300' : ''}`}>
                  <input type="radio" name="recarga-metodo" data-testid={`recarga-metodo-${m}`} className="h-5 w-5" checked={metodo_efectivo === m} onChange={() => set_metodo(m)} />
                  {metodos_texto[m].nombre}
                </label>
              ))}
            </div>
            {es_ves && info.ves && (
              <p className="text-xs text-radar-400" data-testid="recarga-tasa">
                {t.tasa(info.ves.tasa, hora(info.ves.tasa_at))} {t.tasa_aviso}
              </p>
            )}
          </fieldset>

          <fieldset className="panel space-y-2 p-3">
            <legend className="px-1 text-xs text-radar-400">{t.paquetes}</legend>
            <ul role="radiogroup" aria-label={t.paquetes} className="grid gap-2 sm:grid-cols-2">
              {info.paquetes.map((p) => {
                const precio = es_ves && info.ves ? texto_dinero(info.ves.precios[p.id] ?? 0, 'Bs.') : texto_dinero(p.usd_minor, 'US$');
                return (
                  <li key={p.id}>
                    <label data-testid="recarga-paquete" data-paquete={p.id} className={`${radio} flex-col items-start ${paquete_id === p.id ? 'border-amber-400' : ''}`}>
                      <span className="flex w-full items-center gap-2">
                        <input type="radio" name="recarga-paquete" className="h-5 w-5" checked={paquete_id === p.id} onChange={() => set_paquete(p.id)} aria-label={`${nombre_paquete(p.id)}, ${texto_anclas(p.anclas)}, ${precio}`} />
                        <b className="text-radar-100">{nombre_paquete(p.id)}</b>
                      </span>
                      <span className="text-amber-300">{t.anclas(p.anclas)}</span>
                      <span className="text-xs text-radar-400">{p.bonus_pct > 0 ? t.bonus(p.bonus_pct) : t.sin_bonus}</span>
                      <span data-testid="recarga-precio" className="text-radar-100">{precio}</span>
                      {es_ves && <span className="text-xs text-radar-400">{texto_dinero(p.usd_minor, 'US$')}</span>}
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>

          <section aria-label={t.resumen} data-testid="recarga-resumen" className="panel space-y-2 p-3 text-sm">
            <h4 className="font-bold text-radar-200">{t.resumen}</h4>
            {paquete ? (
              <>
                <p>{t.resumen_linea(nombre_paquete(paquete.id), paquete.anclas)}</p>
                <p>
                  {t.total}: <b data-testid="recarga-total" className="text-amber-300">{es_ves && ves_minor !== undefined ? texto_dinero(ves_minor, 'Bs.') : texto_dinero(paquete.usd_minor, 'US$')}</b>
                  {es_ves && <span className="text-xs text-radar-400"> ({texto_dinero(paquete.usd_minor, 'US$')})</span>}
                </p>
              </>
            ) : (
              <p className="text-radar-400">{t.paquetes}</p>
            )}
            {!es_ves && <p className="text-xs text-radar-400">{t.solo_pasarela}</p>}
            <label className="flex items-start gap-2 text-xs text-radar-200">
              <input data-testid="recarga-terminos" type="checkbox" className="mt-0.5 h-5 w-5" checked={acepto} onChange={(e) => set_acepto(e.target.checked)} />
              <span>{t.terminos_check}</span>
            </label>
            {error && (
              <p role="alert" data-testid="recarga-error" className="text-alert-400">
                {error}
              </p>
            )}
            {redirigiendo && (
              <p role="status" data-testid="recarga-redirigiendo" className="text-amber-300">
                {t.redirigiendo}
              </p>
            )}
            <button type="button" data-testid="recarga-pagar" className="btn btn-primary min-h-11 w-full" disabled={!paquete || !metodo_efectivo || !acepto || ocupado || redirigiendo || (saldo !== null && saldo < 0)} onClick={() => void pagar()}>
              {ocupado ? t.pagar_ocupado : metodo_efectivo ? metodos_texto[metodo_efectivo].boton : t.metodo}
            </button>
          </section>
        </>
      )}

      <Legal />

      <section aria-label={t.historial} data-testid="recarga-historial" className="panel space-y-1 p-3 text-sm">
        <h4 className="font-bold text-radar-200">{t.historial}</h4>
        {recibos && recibos.length === 0 && <p className="text-radar-400">{t.historial_vacio}</p>}
        <ul className="space-y-1">
          {(recibos ?? []).map((r) => (
            <li key={r.ref} data-testid="recarga-recibo" className="text-radar-300">
              {t.historial_linea(nombre_paquete(r.paquete_id), r.anclas, estados_recarga[r.estado]?.titulo ?? r.estado)}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
