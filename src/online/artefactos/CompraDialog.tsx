import { useEffect, useRef, useState } from 'react';
import { comprar, es_fallo_de_red, mensaje_error, nueva_idem_key } from './artefactos_api';
import { useIdiomaOpcional } from '../../i18n/contexto';
import { t, texto_anclas, texto_item, texto_precio } from './textos';
import type { comprar_respuesta, item_tienda } from './types';

export interface compra_dialog_props {
  item: item_tienda;
  balance: number;
  on_close: () => void;
  /** Compra hecha (o repetida): la página actualiza saldo y catálogo y anuncia el resultado. */
  on_done: (r: comprar_respuesta) => void;
  /** Error definitivo del servidor que cambia el estado (ya poseído, límite): la página recarga. */
  on_stale: () => void;
}

/**
 * Confirmación de compra: botón deshabilitado durante la petición, una `idem_key` por intento (el reintento tras un fallo
 * de red la reutiliza y no cobra dos veces) y errores por código.
 */
export default function CompraDialog({ item, balance, on_close, on_done, on_stale }: compra_dialog_props) {
  const idioma = useIdiomaOpcional();
  const nombre = texto_item(item.id, idioma).nombre;
  const tope = item.permanent ? 1 : Math.max(1, Math.min(99, item.max_stock - item.owned));
  const [qty, set_qty] = useState(1);
  const [enviando, set_enviando] = useState(false);
  const [error, set_error] = useState<string | null>(null);
  const clave = useRef(nueva_idem_key());
  const raiz = useRef<HTMLDivElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const total = item.price * qty;
  const faltan = Math.max(0, total - balance);

  useEffect(() => {
    const previo = document.activeElement as HTMLElement | null;
    titulo.current?.focus();
    return () => previo?.focus?.();
  }, []);

  const cambiar_qty = (n: number) => {
    set_qty(Math.min(tope, Math.max(1, n)));
    clave.current = nueva_idem_key(); // otra cantidad = otro intento
    set_error(null);
  };

  async function confirmar() {
    set_enviando(true);
    set_error(null);
    try {
      const r = await comprar(item.id, qty, clave.current);
      on_done(r);
    } catch (e) {
      set_error(mensaje_error(e));
      if (!es_fallo_de_red(e)) {
        clave.current = nueva_idem_key(); // el servidor respondió: el siguiente intento es nuevo
        const code = (e as { code?: string }).code;
        if (code === 'already_owned' || code === 'max_stock_reached' || code === 'item_unavailable') on_stale();
      }
      set_enviando(false);
    }
  }

  const teclas = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && !enviando) {
      e.stopPropagation();
      on_close();
      return;
    }
    if (e.key !== 'Tab') return;
    const f = [...(raiz.current?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? [])];
    if (!f.length) return;
    const activo = document.activeElement;
    if (e.shiftKey && (activo === f[0] || activo === titulo.current)) {
      e.preventDefault();
      f[f.length - 1].focus();
    } else if (!e.shiftKey && activo === f[f.length - 1]) {
      e.preventDefault();
      f[0].focus();
    }
  };

  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-black/80" onKeyDown={teclas}>
      <div className="flex min-h-full items-center justify-center p-3">
        <div
          ref={raiz}
          role="dialog"
          aria-modal="true"
          aria-labelledby="compra-titulo"
          data-testid="compra-dialog"
          className="panel w-full max-w-sm space-y-3 bg-radar-950 p-4"
        >
          <h3 id="compra-titulo" ref={titulo} tabIndex={-1} className="text-lg font-bold text-radar-200 outline-none">
            {t.compra.titulo}: {nombre}
          </h3>
          {!item.permanent && (
            <div className="flex items-center gap-2" role="group" aria-label={t.compra.cantidad}>
              <span className="text-sm text-radar-400">{t.compra.cantidad}</span>
              <button type="button" data-testid="compra-menos" className="btn min-h-11 min-w-11" aria-label={t.compra.menos} disabled={enviando || qty <= 1} onClick={() => cambiar_qty(qty - 1)}>
                −
              </button>
              <output data-testid="compra-qty" aria-live="polite" className="min-w-8 text-center tabular-nums">
                {qty}
              </output>
              <button type="button" data-testid="compra-mas" className="btn min-h-11 min-w-11" aria-label={t.compra.mas} disabled={enviando || qty >= tope} onClick={() => cambiar_qty(qty + 1)}>
                +
              </button>
              {qty >= tope && <span className="text-xs text-radar-400">{t.tienda.limite(tope)}</span>}
            </div>
          )}
          <dl className="grid grid-cols-2 gap-1 text-sm">
            <dt className="text-radar-400">{t.compra.total}</dt>
            <dd data-testid="compra-total" className="font-bold tabular-nums text-amber-400">{texto_precio(total)}</dd>
            <dt className="text-radar-400">{t.compra.saldo_actual}</dt>
            <dd className="tabular-nums">{texto_anclas(balance)}</dd>
            <dt className="text-radar-400">{t.compra.saldo_resultante}</dt>
            <dd data-testid="compra-saldo-resultante" className="tabular-nums">{faltan > 0 ? '—' : texto_anclas(balance - total)}</dd>
          </dl>
          {faltan > 0 && (
            <p data-testid="compra-faltan" className="rounded border border-amber-400/60 p-2 text-sm text-amber-300">
              {t.compra.faltan(faltan)}
            </p>
          )}
          {error && (
            <p data-testid="compra-error" role="alert" className="rounded border border-alert-500 p-2 text-sm text-alert-400">
              {error}
            </p>
          )}
          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="button" data-testid="compra-confirmar" className="btn btn-primary min-h-11 flex-1" disabled={enviando || faltan > 0} onClick={() => void confirmar()}>
              {enviando ? t.compra.comprando : t.compra.confirmar}
            </button>
            <button type="button" data-testid="compra-cancelar" className="btn min-h-11 flex-1" disabled={enviando} onClick={on_close}>
              {error ? t.compra.cerrar : t.compra.cancelar}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
