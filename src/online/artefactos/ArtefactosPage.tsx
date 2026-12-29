import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  clasificar_fallo, get_catalogo, get_inventario, get_saldo, mensaje_error, reclamar_bonificacion,
} from './artefactos_api';
import CompraDialog from './CompraDialog';
import HistorialTab from './HistorialTab';
import InventarioTab from './InventarioTab';
import ItemCard from './ItemCard';
import PartidasTab from './PartidasTab';
import RecargarTab from './RecargarTab';
import { get_recarga_paquetes } from './recargas_api';
import { categorias, modos, moneda, nombre_item, rarezas, t, t_recarga } from './textos';
import type { comprar_respuesta, equipamiento, item_tienda, kind_item, modo_item, rareza, recarga_paquetes_respuesta, saldo_respuesta } from './types';
import { api_error } from '../http';

export type pestana = 'tienda' | 'inventario' | 'historial' | 'partidas' | 'recargar';
const pestanas_base: pestana[] = ['tienda', 'inventario', 'historial', 'partidas'];

export interface artefactos_page_props {
  on_back: () => void;
  /** Se llama cuando cambia el saldo (el menú online lo muestra). */
  on_balance?: (balance: number) => void;
  /** Pestaña con la que se abre (p. ej. «partidas» desde el fin de una sala artefactos). */
  initial_tab?: pestana;
  /** Referencia opaca de retorno del checkout (`?recarga=`): abre «Recargar» en el estado de ese pedido. */
  recarga_ref?: string | null;
}

const vacio: equipamiento = { casco: null, estela: null, hundimiento: null };

/**
 * Pestaña «Artefactos»: saldo en Anclas, tienda, inventario con equipar, bonificación diaria e historial.
 * Solo consume `/api/artefactos/*` (simulado o real); sin sesión no se monta.
 */
export default function ArtefactosPage({ on_back, on_balance, initial_tab = 'tienda', recarga_ref }: artefactos_page_props) {
  const [pestana, set_pestana] = useState<pestana>(initial_tab);
  // Recargas: solo aparece la pestaña si el servidor las ofrece (apagadas o sin claves = oculta, sin errores).
  const [recarga_info, set_recarga_info] = useState<recarga_paquetes_respuesta | null>(null);
  const [catalogo, set_catalogo] = useState<item_tienda[]>([]);
  const [saldo, set_saldo] = useState<saldo_respuesta | null>(null);
  const [equipment, set_equipment] = useState<equipamiento>(vacio);
  const [estado, set_estado] = useState<'cargando' | 'listo' | 'error'>('cargando');
  const [fallo, set_fallo] = useState<{ tipo: ReturnType<typeof clasificar_fallo>; mensaje: string } | null>(null);
  const [comprando, set_comprando] = useState<item_tienda | null>(null);
  const [anuncio, set_anuncio] = useState('');
  const [bono_ocupado, set_bono_ocupado] = useState(false);
  const [bono_error, set_bono_error] = useState<string | null>(null);
  const [f_kind, set_f_kind] = useState<'' | kind_item>('');
  const [f_modo, set_f_modo] = useState<'' | modo_item>('');
  const [f_rareza, set_f_rareza] = useState<'' | rareza>('');
  const [f_pagar, set_f_pagar] = useState(false);
  const titulo = useRef<HTMLHeadingElement>(null);

  const cargar = useCallback(async (silencioso = false) => {
    if (!silencioso) set_estado('cargando');
    try {
      const [c, inv, s] = await Promise.all([get_catalogo(), get_inventario(), get_saldo()]);
      set_catalogo(c.items);
      set_equipment(inv.equipment);
      set_saldo(s);
      set_estado('listo');
      set_fallo(null);
    } catch (e) {
      if (!silencioso) {
        set_fallo({ tipo: clasificar_fallo(e), mensaje: mensaje_error(e) });
        set_estado('error');
      }
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  useEffect(() => {
    let vivo = true;
    get_recarga_paquetes()
      .then((r) => vivo && Array.isArray(r?.paquetes) && r.paquetes.length > 0 && Array.isArray(r.metodos) && r.metodos.length > 0 && set_recarga_info(r))
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, []);

  useEffect(() => {
    if (recarga_ref && recarga_info) set_pestana('recargar');
  }, [recarga_ref, recarga_info]);

  const pestanas = useMemo<pestana[]>(() => (recarga_info ? [...pestanas_base, 'recargar'] : pestanas_base), [recarga_info]);

  const balance = saldo?.balance ?? null;
  useEffect(() => {
    if (balance !== null) on_balance?.(balance);
  }, [balance, on_balance]);

  const visibles = useMemo(
    () =>
      catalogo.filter(
        (i) =>
          (!f_kind || i.kind === f_kind) &&
          (!f_modo || i.modes.includes(f_modo)) &&
          (!f_rareza || i.rarity === f_rareza) &&
          (!f_pagar || (balance !== null && balance >= i.price)),
      ),
    [catalogo, f_kind, f_modo, f_rareza, f_pagar, balance],
  );

  function compra_hecha(r: comprar_respuesta) {
    set_comprando(null);
    set_saldo((s) => (s ? { ...s, balance: r.balance } : s));
    set_anuncio(r.replay ? t.compra.repetida(nombre_item(r.item_id), r.balance) : t.compra.exito(nombre_item(r.item_id), r.balance));
    void cargar(true);
  }

  async function reclamar() {
    set_bono_ocupado(true);
    set_bono_error(null);
    try {
      const r = await reclamar_bonificacion();
      set_anuncio(t.bono.exito(r.amount, r.streak));
      await cargar(true);
    } catch (e) {
      set_bono_error(mensaje_error(e));
      if (e instanceof api_error && e.code === 'already_claimed') await cargar(true);
    } finally {
      set_bono_ocupado(false);
    }
  }

  // Navegación por teclado entre pestañas (flechas, Inicio, Fin).
  const teclas_pestanas = (e: React.KeyboardEvent) => {
    const i = pestanas.indexOf(pestana);
    let n = i;
    if (e.key === 'ArrowRight') n = (i + 1) % pestanas.length;
    else if (e.key === 'ArrowLeft') n = (i - 1 + pestanas.length) % pestanas.length;
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = pestanas.length - 1;
    else return;
    e.preventDefault();
    set_pestana(pestanas[n]);
    document.getElementById(`artefactos-tab-${pestanas[n]}`)?.focus();
  };

  const select = 'min-h-11 w-full rounded border border-radar-600 bg-radar-950 p-2 text-radar-200';

  return (
    <section data-testid="artefactos-page" aria-labelledby="artefactos-titulo" className="space-y-3">
      <header className="panel flex flex-wrap items-center justify-between gap-2 p-3">
        <h2 id="artefactos-titulo" ref={titulo} tabIndex={-1} className="text-lg font-bold uppercase tracking-[0.15em] text-radar-300 outline-none">
          {t.pagina.titulo}
        </h2>
        <p className="text-sm text-radar-300">
          {t.pagina.saldo}:{' '}
          <b data-testid="artefactos-saldo" aria-live="polite" className="tabular-nums text-amber-400">
            {balance === null ? '—' : `${balance} ${moneda.simbolo} ${balance === 1 ? moneda.uno : moneda.otros}`}
          </b>
        </p>
        <button type="button" data-testid="artefactos-volver" className="btn min-h-11" onClick={on_back}>
          {t.pagina.volver}
        </button>
      </header>

      <p data-testid="artefactos-anuncio" role="status" aria-live="polite" className={anuncio ? 'panel p-2 text-sm text-radar-200' : 'sr-only'}>
        {anuncio}
      </p>

      {estado === 'cargando' && (
        <p data-testid="artefactos-cargando" role="status" className="panel p-6 text-center text-radar-300">
          {t.pagina.cargando}
        </p>
      )}

      {estado === 'error' && fallo && (
        <div data-testid="artefactos-error" data-tipo={fallo.tipo} role="alert" className="panel space-y-2 border-alert-500 p-4 text-center text-sm text-alert-400">
          <p>
            {t.pagina.error_carga} {fallo.tipo === 'sesion' ? t.pagina.sesion_caducada : fallo.mensaje}
          </p>
          {fallo.tipo !== 'sesion' && (
            <button type="button" data-testid="artefactos-reintentar" className="btn min-h-11" onClick={() => void cargar()}>
              {t.pagina.reintentar}
            </button>
          )}
        </div>
      )}

      {estado === 'listo' && saldo && (
        <>
          <section aria-labelledby="bono-titulo" className="panel flex flex-wrap items-center justify-between gap-2 p-3" data-testid="bonificacion">
            <div className="text-sm">
              <h3 id="bono-titulo" className="font-bold text-radar-200">
                {t.bono.titulo}
              </h3>
              <p className="text-xs text-radar-400">
                <span data-testid="bono-racha">{t.bono.racha(saldo.streak)}</span> · <span data-testid="bono-hoy">{t.pagina.ganadas_hoy(saldo.earned_today, saldo.daily_cap)}</span>
              </p>
            </div>
            {saldo.can_claim ? (
              <button type="button" data-testid="bono-reclamar" className="btn btn-primary min-h-11" disabled={bono_ocupado} onClick={() => void reclamar()}>
                {bono_ocupado ? t.bono.reclamando : t.bono.reclamar}
              </button>
            ) : (
              <p data-testid="bono-ya" className="text-xs text-radar-300">
                {t.bono.ya}
              </p>
            )}
            {bono_error && (
              <p data-testid="bono-error" role="alert" className="w-full text-sm text-alert-400">
                {bono_error}
              </p>
            )}
          </section>

          <div role="tablist" aria-label={t.pagina.pestanas} className="flex flex-wrap gap-1" onKeyDown={teclas_pestanas}>
            {pestanas.map((p) => (
              <button
                key={p}
                type="button"
                role="tab"
                id={`artefactos-tab-${p}`}
                data-testid={`artefactos-tab-${p}`}
                aria-selected={pestana === p}
                aria-controls={`artefactos-panel-${p}`}
                tabIndex={pestana === p ? 0 : -1}
                className={`btn min-h-11 min-w-[6.5rem] flex-1 px-2 ${pestana === p ? 'border-amber-400 text-amber-300 underline underline-offset-4' : ''}`}
                onClick={() => set_pestana(p)}
              >
                {p === 'partidas' ? t.partidas.pestana : p === 'recargar' ? t_recarga.pestana : t.pagina[p]}
              </button>
            ))}
          </div>

          <div role="tabpanel" id={`artefactos-panel-${pestana}`} aria-labelledby={`artefactos-tab-${pestana}`}>
            {pestana === 'tienda' && (
              <div data-testid="tienda" className="space-y-3">
                <form role="search" aria-label={t.tienda.filtros} className="panel grid gap-2 p-3 sm:grid-cols-3" onSubmit={(e) => e.preventDefault()}>
                  <label className="text-xs text-radar-400">
                    {t.tienda.categoria}
                    <select data-testid="filtro-kind" className={select} value={f_kind} onChange={(e) => set_f_kind(e.target.value as '' | kind_item)}>
                      <option value="">{t.tienda.todas}</option>
                      {(['cosmetico', 'consumible'] as kind_item[]).map((k) => (
                        <option key={k} value={k}>
                          {categorias[k]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs text-radar-400">
                    {t.tienda.modo}
                    <select data-testid="filtro-modo" className={select} value={f_modo} onChange={(e) => set_f_modo(e.target.value as '' | modo_item)}>
                      <option value="">{t.tienda.todos}</option>
                      {(Object.keys(modos) as modo_item[]).map((m) => (
                        <option key={m} value={m}>
                          {modos[m]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs text-radar-400">
                    {t.tienda.rareza}
                    <select data-testid="filtro-rareza" className={select} value={f_rareza} onChange={(e) => set_f_rareza(e.target.value as '' | rareza)}>
                      <option value="">{t.tienda.todas}</option>
                      {(Object.keys(rarezas) as rareza[]).map((r) => (
                        <option key={r} value={r}>
                          {rarezas[r].nombre}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex min-h-11 items-center gap-2 text-sm text-radar-200 sm:col-span-3">
                    <input data-testid="filtro-pagar" type="checkbox" className="h-5 w-5" checked={f_pagar} onChange={(e) => set_f_pagar(e.target.checked)} />
                    {t.tienda.asequibles}
                  </label>
                </form>
                {visibles.length === 0 ? (
                  <p data-testid="tienda-vacio" className="panel p-4 text-center text-sm text-radar-300">
                    {t.tienda.vacio}
                  </p>
                ) : (
                  <ul data-testid="tienda-lista" className="grid gap-2 sm:grid-cols-2">
                    {visibles.map((i) => (
                      <ItemCard key={i.id} item={i} balance={balance} on_buy={set_comprando} />
                    ))}
                  </ul>
                )}
              </div>
            )}
            {pestana === 'inventario' && (
              <InventarioTab
                catalogo={catalogo}
                equipment={equipment}
                on_equipment={set_equipment}
                on_announce={set_anuncio}
                on_stale={() => void cargar(true)}
              />
            )}
            {pestana === 'historial' && <HistorialTab key={saldo.balance} />}
            {pestana === 'partidas' && <PartidasTab />}
            {pestana === 'recargar' && recarga_info && <RecargarTab info={recarga_info} saldo={balance} ref_inicial={recarga_ref} on_credited={() => void cargar(true)} />}
          </div>
        </>
      )}

      {comprando && balance !== null && (
        <CompraDialog item={comprando} balance={balance} on_close={() => set_comprando(null)} on_done={compra_hecha} on_stale={() => void cargar(true)} />
      )}
    </section>
  );
}
