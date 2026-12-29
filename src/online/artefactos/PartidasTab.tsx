import { useCallback, useEffect, useState } from 'react';
import { get_partidas, mensaje_error } from './artefactos_api';
import { t } from './textos';
import type { partida_artefactos } from './types';

const fecha = (ms: number) => {
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' });
};

/** Historial aparte de partidas de salas «artefactos»: no entra en «Mi récord» ni en el ranking. */
export default function PartidasTab() {
  const [filas, set_filas] = useState<partida_artefactos[]>([]);
  const [cursor, set_cursor] = useState<string | null>(null);
  const [cargando, set_cargando] = useState(true);
  const [error, set_error] = useState<string | null>(null);

  const cargar = useCallback(async (desde: string | null, reemplazar: boolean) => {
    set_cargando(true);
    set_error(null);
    try {
      const r = await get_partidas(desde);
      set_filas((f) => (reemplazar ? r.matches : [...f, ...r.matches]));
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
    <div data-testid="partidas" className="space-y-2">
      <p data-testid="partidas-aviso" className="panel p-2 text-xs text-radar-300">
        {t.partidas.aviso}
      </p>
      {error && (
        <div role="alert" data-testid="partidas-error" className="panel flex flex-wrap items-center justify-between gap-2 border-alert-500 p-2 text-sm text-alert-400">
          <span>{error}</span>
          <button type="button" data-testid="partidas-reintentar" className="btn min-h-11" onClick={() => void cargar(cursor, filas.length === 0)}>
            {t.pagina.reintentar}
          </button>
        </div>
      )}
      {cargando && filas.length === 0 && !error && (
        <p data-testid="partidas-cargando" role="status" className="panel p-4 text-center text-sm text-radar-300">
          {t.partidas.cargando}
        </p>
      )}
      {!cargando && !error && filas.length === 0 && (
        <p data-testid="partidas-vacio" className="panel p-4 text-center text-sm text-radar-300">
          {t.partidas.vacio}
        </p>
      )}
      {filas.length > 0 && (
        <ul className="space-y-2">
          {filas.map((m, i) => (
            <li key={`${m.finished_at}-${i}`} data-testid="partida" data-won={m.won ? 'true' : 'false'} className="panel flex min-w-0 items-center justify-between gap-3 p-3 text-sm">
              <div className="min-w-0">
                <b className={`block break-words ${m.won ? 'text-radar-300' : 'text-alert-400'}`}>
                  <span aria-hidden="true">{m.won ? '★ ' : '✖ '}</span>
                  {m.won ? t.partidas.victoria : t.partidas.derrota} {t.partidas.contra(m.opponent_nickname)}
                </b>
                <span className="text-xs text-radar-400">{fecha(m.finished_at)}</span>
              </div>
              <div className="shrink-0 text-right text-xs text-radar-300">
                <span className="block">{t.partidas.disparos(m.shots, m.hits)}</span>
                <span className="block text-radar-400">{t.partidas.del_rival(m.opponent_shots, m.opponent_hits)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
      {cursor && (
        <button type="button" data-testid="partidas-mas" className="btn min-h-11 w-full" disabled={cargando} onClick={() => void cargar(cursor, false)}>
          {cargando ? t.partidas.cargando : t.partidas.cargar_mas}
        </button>
      )}
    </div>
  );
}
