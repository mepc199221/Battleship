import { useCallback, useEffect, useState } from 'react';
import { api_error } from '../http';
import { obtener_ranking_global } from '../historia/api';
import { ranking_error_message } from './ranking_api';
import type { ranking_global_response } from './types';

export interface ranking_global_props {
  /** Lleva al acceso (inicio de sesión o registro). Si falta, solo se muestra el texto. */
  on_login?: () => void;
}

const cols = 'grid-cols-[3rem_minmax(0,1fr)_3.5rem_4rem_3.5rem]';

/** Ranking GLOBAL del modo historia: todos los jugadores registrados, por puntos totales de campaña. */
export default function RankingGlobal({ on_login }: ranking_global_props) {
  const [data, set_data] = useState<ranking_global_response | null>(null);
  const [state, set_state] = useState<'loading' | 'ready' | 'error' | 'login'>('loading');
  const [error, set_error] = useState('');

  const load = useCallback(async () => {
    set_state('loading');
    try {
      set_data(await obtener_ranking_global());
      set_state('ready');
    } catch (e) {
      if (e instanceof api_error && e.status === 401) {
        set_state('login');
        return;
      }
      set_error(ranking_error_message(e));
      set_state('error');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (state === 'loading')
    return (
      <p data-testid="ranking-global-loading" role="status" className="panel p-4 text-center text-sm text-amber-300">
        Cargando el ranking global…
      </p>
    );

  if (state === 'login')
    return (
      <div data-testid="ranking-global-login-required" role="alert" className="panel space-y-3 border-amber-400/60 p-4 text-center">
        <p className="text-sm text-amber-300">El ranking global es para jugadores registrados. Regístrate o inicia sesión para ver tu puesto y guardar tu progreso.</p>
        {on_login && (
          <button type="button" data-testid="ranking-global-login" className="btn btn-primary min-h-11" onClick={on_login}>
            Iniciar sesión / Registrarse
          </button>
        )}
      </div>
    );

  if (state === 'error')
    return (
      <div data-testid="ranking-global-error" role="alert" className="panel space-y-3 p-4 text-center">
        <p className="text-sm text-alert-400">{error}</p>
        <button type="button" data-testid="ranking-global-retry" className="btn min-h-11" onClick={() => void load()}>
          Reintentar
        </button>
      </div>
    );

  const entries = data?.entries ?? [];
  const me = data?.me ?? null;
  const me_in_top = entries.some((e) => e.is_me);

  return (
    <div className="space-y-3">
      {me ? (
        <p data-testid="ranking-global-mi-puesto" className="panel border-amber-400 p-3 text-center text-sm text-amber-300">
          Tu puesto: <b className="tabular-nums">#{me.rank}</b> de <span className="tabular-nums">{data?.total_jugadores ?? '?'}</span> · {me.puntos_totales} puntos
        </p>
      ) : (
        entries.length > 0 && (
          <p data-testid="ranking-global-sin-puesto" className="panel p-3 text-center text-sm text-radar-400">
            Aún no tienes puesto: conquista un país del modo historia para entrar en el ranking.
          </p>
        )
      )}

      {entries.length === 0 ? (
        <p data-testid="ranking-global-empty" className="panel p-4 text-center text-sm text-radar-400">
          Aún nadie ha conquistado un país: sé el primero.
        </p>
      ) : (
        <ol data-testid="ranking-global-list" className="space-y-2">
          <li aria-hidden="true" className={`grid ${cols} items-center gap-2 px-3 text-[10px] uppercase tracking-wider text-amber-300/80`}>
            <span>Puesto</span>
            <span>Jugador</span>
            <span className="text-right">Puntos</span>
            <span className="text-right">Estrellas</span>
            <span className="text-right">Países</span>
          </li>
          {entries.map((e) => (
            <li
              key={`${e.rank}-${e.nickname}`}
              data-testid="ranking-global-row"
              data-self={e.is_me ? 'true' : 'false'}
              aria-current={e.is_me ? 'true' : undefined}
              className={`panel grid ${cols} items-center gap-2 p-3 text-sm ${e.is_me ? 'border-amber-400 bg-amber-400/10' : 'border-amber-400/20'}`}
            >
              <span data-testid="ranking-global-pos" className="tabular-nums text-amber-300">{e.rank}</span>
              <span data-testid="ranking-global-nickname" className="truncate font-bold uppercase text-radar-300">
                {e.nickname}
                {e.is_me && <span className="ml-1 text-xs text-amber-400">(tú)</span>}
              </span>
              <span data-testid="ranking-global-puntos" aria-label="Puntos" className="text-right tabular-nums">{e.puntos_totales}</span>
              <span data-testid="ranking-global-estrellas" aria-label="Estrellas" className="text-right tabular-nums text-amber-400">★ {e.estrellas_totales}</span>
              <span data-testid="ranking-global-paises" aria-label="Países" className="text-right tabular-nums">{e.conquistados}</span>
            </li>
          ))}
          {me && !me_in_top && (
            <>
              <li aria-hidden="true" className="text-center text-radar-400">⋮</li>
              <li
                data-testid="ranking-global-row-me"
                data-self="true"
                aria-current="true"
                className={`panel grid ${cols} items-center gap-2 border-amber-400 bg-amber-400/10 p-3 text-sm`}
              >
                <span className="tabular-nums text-amber-300">{me.rank}</span>
                <span className="truncate font-bold uppercase text-radar-300">
                  Tú <span className="text-xs text-amber-400">(fuera del top)</span>
                </span>
                <span className="text-right tabular-nums">{me.puntos_totales}</span>
                <span className="text-right tabular-nums text-amber-400">★ {me.estrellas_totales}</span>
                <span className="text-right tabular-nums">{me.conquistados}</span>
              </li>
            </>
          )}
        </ol>
      )}
    </div>
  );
}
