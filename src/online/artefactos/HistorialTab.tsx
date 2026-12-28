import { useCallback, useEffect, useState } from 'react';
import { get_historial, mensaje_error } from './artefactos_api';
import { motivos, t, texto_anclas } from './textos';
import type { movimiento } from './types';

const fecha = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' });
};

/** Historial de movimientos del propio usuario (más recientes primero, paginado). */
export default function HistorialTab() {
  const [filas, set_filas] = useState<movimiento[]>([]);
  const [cursor, set_cursor] = useState<string | null>(null);
  const [cargando, set_cargando] = useState(true);
  const [error, set_error] = useState<string | null>(null);

  const cargar = useCallback(async (desde: string | null, reemplazar: boolean) => {
    set_cargando(true);
    set_error(null);
    try {
      const r = await get_historial(desde);
      set_filas((f) => (reemplazar ? r.movements : [...f, ...r.movements]));
      set_cursor(r.next_cursor);
    } catch (e) {
      set_error(mensaje_error(e));
    } finally {
      set_cargando(false);
    }
  }, []);

  useEffect(() => {
    void cargar(null, true);
  }, [cargar]);

  return (
    <div data-testid="historial" className="space-y-2">
      {error && (
        <div role="alert" data-testid="historial-error" className="panel flex flex-wrap items-center justify-between gap-2 border-alert-500 p-2 text-sm text-alert-400">
          <span>{error}</span>
          <button type="button" data-testid="historial-reintentar" className="btn min-h-11" onClick={() => void cargar(cursor, filas.length === 0)}>
            {t.pagina.reintentar}
          </button>
        </div>
      )}
      {cargando && filas.length === 0 && !error && (
        <p data-testid="historial-cargando" role="status" className="panel p-4 text-center text-sm text-radar-300">
          {t.historial.cargando}
        </p>
      )}
      {!cargando && !error && filas.length === 0 && (
        <p data-testid="historial-vacio" className="panel p-4 text-center text-sm text-radar-300">
          {t.historial.vacio}
        </p>
      )}
      {filas.length > 0 && (
        <ul className="space-y-2">
          {filas.map((m, i) => (
            <li key={`${m.created_at}-${i}`} data-testid="movimiento" data-delta={m.delta} className="panel flex min-w-0 items-center justify-between gap-3 p-3 text-sm">
              <div className="min-w-0">
                <b className="block break-words text-radar-200">{motivos[m.reason] ?? m.reason}</b>
                <span className="text-xs text-radar-400">{fecha(m.created_at)}</span>
              </div>
              <div className="shrink-0 text-right">
                <b className="block tabular-nums text-amber-400">
                  <span className="sr-only">{m.delta >= 0 ? t.historial.ingreso : t.historial.gasto}: </span>
                  {m.delta >= 0 ? '+' : '−'}
                  {texto_anclas(Math.abs(m.delta))}
                </b>
                <span className="text-xs text-radar-400">{t.historial.saldo_despues(m.balance_after)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
      {cursor && (
        <button type="button" data-testid="historial-mas" className="btn min-h-11 w-full" disabled={cargando} onClick={() => void cargar(cursor, false)}>
          {cargando ? t.historial.cargando : t.historial.cargar_mas}
        </button>
      )}
    </div>
  );
}
