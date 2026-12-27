import { useCallback, useEffect, useState } from 'react';
import GeneralAvatar from '../../components/GeneralAvatar';
import { format_percent, level_for, sort_ranking } from './format';
import { get_ranking, ranking_error_message } from './ranking_api';
import type { ranking_row } from './types';

export interface ranking_page_props {
  /** Resalta la fila propia cuando el servidor no marca `is_self`. */
  my_user_id?: string;
  on_back?: () => void;
  on_history?: () => void;
  on_add_friends?: () => void;
}

export default function RankingPage({ my_user_id, on_back, on_history, on_add_friends }: ranking_page_props) {
  const [rows, set_rows] = useState<ranking_row[]>([]);
  const [state, set_state] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, set_error] = useState('');

  const load = useCallback(async () => {
    set_state('loading');
    try {
      const res = await get_ranking();
      set_rows(sort_ranking(res.rows));
      set_state('ready');
    } catch (e) {
      set_error(ranking_error_message(e));
      set_state('error');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const only_me = rows.length <= 1;
  const is_self = (r: ranking_row) => r.is_self ?? r.user_id === my_user_id;

  return (
    <main data-testid="ranking-screen" className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-3 sm:p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg uppercase tracking-[0.25em] text-radar-300">Ranking entre amigos</h1>
        <div className="flex gap-2">
          {on_history && (
            <button type="button" data-testid="ranking-history" className="btn" onClick={on_history}>
              Historial
            </button>
          )}
          {on_back && (
            <button type="button" data-testid="ranking-back" className="btn" onClick={on_back}>
              Volver
            </button>
          )}
        </div>
      </header>

      {state === 'loading' && (
        <p data-testid="ranking-loading" role="status" className="panel p-4 text-center text-sm text-radar-400">
          Cargando ranking…
        </p>
      )}

      {state === 'error' && (
        <div data-testid="ranking-error" role="alert" className="panel space-y-3 p-4 text-center">
          <p className="text-sm text-alert-400">{error}</p>
          <button type="button" data-testid="ranking-retry" className="btn" onClick={() => void load()}>
            Reintentar
          </button>
        </div>
      )}

      {state === 'ready' && (
        <>
          <ol data-testid="ranking-list" className="space-y-2">
            <li aria-hidden="true" className="grid grid-cols-[2rem_1fr_3rem_3rem_4.5rem] items-center gap-2 px-3 text-[10px] uppercase tracking-wider text-radar-400">
              <span>#</span>
              <span>Jugador</span>
              <span className="text-right">V</span>
              <span className="text-right">D</span>
              <span className="text-right">Prec.</span>
            </li>
            {rows.map((r, i) => (
              <li
                key={r.user_id}
                data-testid="ranking-row"
                data-user={r.user_id}
                data-self={is_self(r) ? 'true' : 'false'}
                aria-current={is_self(r) ? 'true' : undefined}
                className={`panel grid grid-cols-[2rem_1fr_3rem_3rem_4.5rem] items-center gap-2 p-3 text-sm ${is_self(r) ? 'border-amber-400 bg-radar-700/60' : ''}`}
              >
                <span data-testid="ranking-pos" className="text-radar-400">{i + 1}</span>
                <span className="flex min-w-0 items-center gap-2">
                  <GeneralAvatar seed={r.general_seed} level={level_for(r.wins)} label={`General de ${r.nickname}`} size={32} />
                  <span data-testid="ranking-nickname" className="truncate font-bold uppercase text-radar-300">
                    {r.nickname}
                    {is_self(r) && <span className="ml-1 text-xs text-amber-400">(tú)</span>}
                  </span>
                </span>
                <span data-testid="ranking-wins" aria-label="Victorias" className="text-right">{r.wins}</span>
                <span data-testid="ranking-losses" aria-label="Derrotas" className="text-right">{r.losses}</span>
                <span data-testid="ranking-accuracy" aria-label="Precisión" className="text-right">{format_percent(r.accuracy)}</span>
              </li>
            ))}
          </ol>
          {only_me && (
            <div data-testid="ranking-empty" className="panel space-y-3 p-4 text-center text-sm text-radar-400">
              <p>{rows.length === 0 ? 'Todavía no hay datos.' : 'Solo apareces tú.'} Agrega amigos para competir en el ranking.</p>
              {on_add_friends && (
                <button type="button" data-testid="ranking-add-friends" className="btn" onClick={on_add_friends}>
                  Agregar amigos
                </button>
              )}
            </div>
          )}
        </>
      )}
    </main>
  );
}
