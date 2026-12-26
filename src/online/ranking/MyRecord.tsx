import { useCallback, useEffect, useState } from 'react';
import GeneralAvatar from '../../components/GeneralAvatar';
import { format_date, format_percent, level_for } from './format';
import { MIN_SHOTS_NOTE, STARS_PER_RANK, compute_record } from './record';
import { get_matches, get_ranking, ranking_error_message } from './ranking_api';
import type { match_item, ranking_row } from './types';

export interface my_record_props {
  my_user_id?: string;
  on_back?: () => void;
  on_ranking?: () => void;
}

/** «Mi récord»: estrellas (1 por victoria), rango, derrotas, total, porcentajes e historial de partidas. */
export default function MyRecord({ my_user_id, on_back, on_ranking }: my_record_props) {
  const [me, set_me] = useState<ranking_row | null>(null);
  const [matches, set_matches] = useState<match_item[]>([]);
  const [cursor, set_cursor] = useState<string | null>(null);
  const [state, set_state] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, set_error] = useState('');
  const [more_busy, set_more_busy] = useState(false);

  const load = useCallback(async () => {
    set_state('loading');
    try {
      const [rank, hist] = await Promise.all([get_ranking(), get_matches()]);
      set_me(rank.rows.find((r) => r.is_self ?? r.user_id === my_user_id) ?? null);
      set_matches(hist.matches);
      set_cursor(hist.next_cursor);
      set_state('ready');
    } catch (e) {
      set_error(ranking_error_message(e));
      set_state('error');
    }
  }, [my_user_id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function more() {
    if (!cursor) return;
    set_more_busy(true);
    try {
      const res = await get_matches(cursor);
      set_matches((m) => [...m, ...res.matches]);
      set_cursor(res.next_cursor);
    } catch (e) {
      set_error(ranking_error_message(e));
    } finally {
      set_more_busy(false);
    }
  }

  const rec = compute_record(me);
  const stars_alt = `${rec.stars} ${rec.stars === 1 ? 'estrella' : 'estrellas'}, rango ${rec.rank_name}${rec.to_next === null ? ', rango máximo' : `, faltan ${rec.to_next} para el siguiente`}`;

  return (
    <main data-testid="record-screen" className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-3 sm:p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg uppercase tracking-[0.25em] text-radar-300">Mi récord</h1>
        <div className="flex gap-2">
          {on_ranking && (
            <button type="button" data-testid="record-ranking" className="btn" onClick={on_ranking}>
              Ranking
            </button>
          )}
          {on_back && (
            <button type="button" data-testid="record-back" className="btn" onClick={on_back}>
              Volver
            </button>
          )}
        </div>
      </header>

      {state === 'loading' && (
        <p data-testid="record-loading" role="status" className="panel p-4 text-center text-sm text-radar-400">
          Cargando tu récord…
        </p>
      )}

      {state === 'error' && (
        <div data-testid="record-error" role="alert" className="panel space-y-3 p-4 text-center">
          <p className="text-sm text-alert-400">{error}</p>
          <button type="button" data-testid="record-retry" className="btn" onClick={() => void load()}>
            Reintentar
          </button>
        </div>
      )}

      {state === 'ready' && (
        <>
          <section data-testid="record-summary" aria-label="Resumen de tu récord" className="panel space-y-3 p-4">
            <div className="flex items-center gap-3">
              <GeneralAvatar seed={me?.general_seed ?? my_user_id ?? 'general'} level={level_for(rec.wins)} label="Tu general" size={64} />
              <div className="min-w-0">
                <p data-testid="record-rank" className="text-sm uppercase tracking-widest text-amber-400">
                  {rec.rank_name}
                  <span role="img" aria-label={`${rec.rank} ${rec.rank === 1 ? 'galón' : 'galones'}`} className="ml-2 text-radar-300">
                    {rec.rank === 0 ? '·' : '▲'.repeat(rec.rank)}
                  </span>
                </p>
                <div data-testid="record-stars" role="img" aria-label={stars_alt} className="flex items-center gap-1 text-xl text-amber-400">
                  {Array.from({ length: STARS_PER_RANK }, (_, i) => (
                    <span key={i} aria-hidden="true" className={i < rec.stars_in_rank || rec.to_next === null ? '' : 'opacity-25'}>
                      {i < rec.stars_in_rank || rec.to_next === null ? '★' : '☆'}
                    </span>
                  ))}
                  <span aria-hidden="true" data-testid="record-stars-count" className="ml-2 text-base text-radar-300">× {rec.stars}</span>
                </div>
                <p data-testid="record-next" className="text-xs text-radar-400">
                  {rec.to_next === null ? 'Rango máximo alcanzado.' : `Te faltan ${rec.to_next} ${rec.to_next === 1 ? 'victoria' : 'victorias'} para el siguiente galón.`}
                </p>
              </div>
            </div>
            <dl className="grid grid-cols-2 gap-2 text-center text-sm sm:grid-cols-3">
              <Stat id="stars" label="Estrellas (victorias)" value={String(rec.stars)} />
              <Stat id="losses" label="Batallas perdidas" value={String(rec.losses)} />
              <Stat id="total" label="Batallas libradas" value={String(rec.total)} />
              <Stat id="winpct" label="Victorias" value={format_percent(rec.win_pct)} />
              <Stat id="accuracy" label="Precisión media" value={format_percent(rec.accuracy)} />
            </dl>
            <p data-testid="record-note" className="text-xs text-radar-400">
              {MIN_SHOTS_NOTE} Abandonar una batalla cuenta como derrota; si el rival abandona, ganas.
            </p>
          </section>

          <section aria-labelledby="record-history-title" className="space-y-2">
            <h2 id="record-history-title" className="text-sm uppercase tracking-widest text-radar-300">Historial de partidas</h2>
            {matches.length === 0 ? (
              <p data-testid="record-empty" className="panel p-4 text-center text-sm text-radar-400">
                Aún no has librado ninguna batalla. Juega una partida online desde «Jugar · salas» y aquí aparecerá tu historial.
              </p>
            ) : (
              <ul data-testid="record-history" className="space-y-2">
                {matches.map((m) => (
                  <li key={m.id} data-testid="record-match" data-result={m.result} className="panel flex flex-wrap items-center justify-between gap-x-3 gap-y-1 p-3 text-sm">
                    <span className={`font-bold uppercase ${m.result === 'win' ? 'text-radar-300' : 'text-alert-400'}`}>
                      {m.result === 'win' ? '★ Victoria' : '✖ Derrota'}
                    </span>
                    <span data-testid="record-match-opponent" className="min-w-0 truncate">vs {m.opponent_nickname}</span>
                    <span className="text-xs text-radar-400">{format_date(m.finished_at)}</span>
                    <span className="w-full text-xs text-radar-400">
                      {m.shots} disparos · {m.hits} impactos · precisión {format_percent(m.accuracy)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {cursor && (
              <button type="button" data-testid="record-more" className="btn w-full" disabled={more_busy} onClick={() => void more()}>
                {more_busy ? 'Cargando…' : 'Ver más partidas'}
              </button>
            )}
          </section>
        </>
      )}
    </main>
  );
}

function Stat({ id, label, value }: { id: string; label: string; value: string }) {
  return (
    <div className="rounded border border-radar-600 p-2">
      <dt className="text-[10px] uppercase tracking-wider text-radar-400">{label}</dt>
      <dd data-testid={`record-${id}`} className="text-lg font-bold text-radar-300">{value}</dd>
    </div>
  );
}
