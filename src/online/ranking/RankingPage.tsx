import { useCallback, useEffect, useRef, useState } from 'react';
import GeneralAvatar from '../../components/GeneralAvatar';
import { format_percent, level_for, sort_ranking } from './format';
import { get_ranking, ranking_error_message } from './ranking_api';
import RankingGlobal from './RankingGlobal';
import type { ranking_row } from './types';

export type ranking_tab = 'amigos' | 'global';

export interface ranking_page_props {
  /** Resalta la fila propia cuando el servidor no marca `is_self`. */
  my_user_id?: string;
  on_back?: () => void;
  on_history?: () => void;
  on_add_friends?: () => void;
  /** Pestaña con la que se abre (por defecto «Entre amigos»). */
  initial_tab?: ranking_tab;
  /** Lleva al acceso desde el ranking global cuando no hay sesión. */
  on_login?: () => void;
}

const tabs: { id: ranking_tab; label: string; icon: string }[] = [
  { id: 'amigos', label: 'Entre amigos', icon: '👥' },
  { id: 'global', label: 'Global', icon: '🌍' },
];

/** Ranking con dos pestañas distintas: entre amigos (partidas online) y global (puntos del modo historia). */
export default function RankingPage({ my_user_id, on_back, on_history, on_add_friends, initial_tab = 'amigos', on_login }: ranking_page_props) {
  const [tab, set_tab] = useState<ranking_tab>(initial_tab);
  const refs = useRef<Record<ranking_tab, HTMLButtonElement | null>>({ amigos: null, global: null });

  const on_key = (e: React.KeyboardEvent) => {
    const i = tabs.findIndex((t) => t.id === tab);
    let next = -1;
    if (e.key === 'ArrowRight') next = (i + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    set_tab(tabs[next].id);
    refs.current[tabs[next].id]?.focus();
  };

  const global = tab === 'global';

  return (
    <main data-testid="ranking-screen" data-tab={tab} className="mx-auto flex w-full max-w-2xl flex-col gap-3 p-3 sm:p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg uppercase tracking-[0.25em] text-radar-300">Ranking</h1>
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

      <div role="tablist" aria-label="Tipo de ranking" onKeyDown={on_key} className="grid grid-cols-2 gap-2">
        {tabs.map((t) => {
          const selected = tab === t.id;
          const tone = t.id === 'global' ? 'border-amber-400 bg-amber-400/10 text-amber-300' : 'border-radar-300 bg-radar-700/60 text-radar-300';
          return (
            <button
              key={t.id}
              ref={(el) => {
                refs.current[t.id] = el;
              }}
              type="button"
              role="tab"
              id={`ranking-tab-${t.id}-btn`}
              data-testid={`ranking-tab-${t.id}`}
              aria-selected={selected}
              aria-controls={`ranking-panel-${t.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => set_tab(t.id)}
              className={`min-h-11 rounded border px-2 py-2 text-sm font-bold uppercase tracking-wider transition ${selected ? tone : 'border-radar-600 text-radar-400 hover:bg-radar-700/50'}`}
            >
              <span aria-hidden="true">{t.icon} </span>
              {t.label}
            </button>
          );
        })}
      </div>

      <section
        role="tabpanel"
        id={`ranking-panel-${tab}`}
        aria-labelledby={`ranking-tab-${tab}-btn`}
        data-testid={`ranking-panel-${tab}`}
        className={`space-y-3 rounded border-l-4 pl-3 ${global ? 'border-amber-400' : 'border-radar-300'}`}
      >
        <div>
          <h2 data-testid="ranking-titulo" className={`text-base font-bold uppercase tracking-[0.2em] ${global ? 'text-amber-300' : 'text-radar-300'}`}>
            {global ? '🌍 Ranking global' : '👥 Ranking entre amigos'}
          </h2>
          <p data-testid="ranking-subtitulo" className="text-xs text-radar-400">
            {global ? 'Todos los jugadores · puntos del modo historia' : 'Solo tú y tus amigos · partidas online'}
          </p>
        </div>
        {global ? <RankingGlobal on_login={on_login} /> : <AmigosPanel my_user_id={my_user_id} on_add_friends={on_add_friends} />}
      </section>
    </main>
  );
}

function AmigosPanel({ my_user_id, on_add_friends }: { my_user_id?: string; on_add_friends?: () => void }) {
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
    <>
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
    </>
  );
}
