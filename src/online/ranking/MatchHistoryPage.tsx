import { useCallback, useEffect, useState } from 'react';
import { format_date, format_percent, accuracy_of } from './format';
import { download_text, export_match, get_matches, ranking_error_message } from './ranking_api';
import type { match_item } from './types';

export interface match_history_props {
  on_back?: () => void;
  /** Para pruebas: sustituye la descarga del archivo. */
  on_export?: (filename: string, markdown: string) => void;
}

export default function MatchHistoryPage({ on_back, on_export = download_text }: match_history_props) {
  const [matches, set_matches] = useState<match_item[]>([]);
  const [cursor, set_cursor] = useState<string | null>(null);
  const [state, set_state] = useState<'loading' | 'ready' | 'error'>('loading');
  const [more_busy, set_more_busy] = useState(false);
  const [error, set_error] = useState('');
  const [export_error, set_export_error] = useState('');
  const [exporting, set_exporting] = useState<string | null>(null);

  const load_first = useCallback(async () => {
    set_state('loading');
    try {
      const res = await get_matches();
      set_matches(res.matches);
      set_cursor(res.next_cursor);
      set_state('ready');
    } catch (e) {
      set_error(ranking_error_message(e));
      set_state('error');
    }
  }, []);

  useEffect(() => {
    void load_first();
  }, [load_first]);

  async function load_more() {
    if (!cursor) return;
    set_more_busy(true);
    set_export_error('');
    try {
      const res = await get_matches(cursor);
      set_matches((prev) => [...prev, ...res.matches.filter((m) => !prev.some((p) => p.id === m.id))]);
      set_cursor(res.next_cursor);
    } catch (e) {
      set_export_error(ranking_error_message(e));
    } finally {
      set_more_busy(false);
    }
  }

  async function do_export(id: string) {
    set_exporting(id);
    set_export_error('');
    try {
      const res = await export_match(id);
      on_export(res.filename, res.markdown);
    } catch (e) {
      set_export_error(ranking_error_message(e));
    } finally {
      set_exporting(null);
    }
  }

  return (
    <main data-testid="history-screen" className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-3 sm:p-4">
      <header className="flex items-center justify-between gap-2">
        <h1 className="text-lg uppercase tracking-[0.25em] text-radar-300">Mis partidas online</h1>
        {on_back && (
          <button type="button" data-testid="history-back" className="btn" onClick={on_back}>
            Volver
          </button>
        )}
      </header>

      {state === 'loading' && (
        <p data-testid="history-loading" role="status" className="panel p-4 text-center text-sm text-radar-400">
          Cargando historial…
        </p>
      )}

      {state === 'error' && (
        <div data-testid="history-error" role="alert" className="panel space-y-3 p-4 text-center">
          <p className="text-sm text-alert-400">{error}</p>
          <button type="button" data-testid="history-retry" className="btn" onClick={() => void load_first()}>
            Reintentar
          </button>
        </div>
      )}

      {state === 'ready' && matches.length === 0 && (
        <p data-testid="history-empty" className="panel p-4 text-center text-sm text-radar-400">
          Aún no hay partidas online
        </p>
      )}

      {state === 'ready' && matches.length > 0 && (
        <ul data-testid="history-list" className="space-y-2">
          {matches.map((m) => (
            <li key={m.id} data-testid="history-row" data-id={m.id} data-result={m.result} className="panel flex flex-wrap items-center gap-3 p-3 text-sm">
              <span
                data-testid="history-result"
                className={`w-20 shrink-0 text-xs font-bold uppercase tracking-wider ${m.result === 'win' ? 'text-radar-400' : 'text-alert-400'}`}
              >
                {m.result === 'win' ? 'Victoria' : 'Derrota'}
              </span>
              <div className="min-w-0 flex-1">
                <div data-testid="history-opponent" className="truncate font-bold uppercase text-radar-300">
                  vs {m.opponent_nickname}
                </div>
                <div className="text-xs text-radar-400">
                  <span data-testid="history-shots">{m.shots} disparos</span> · {format_percent(accuracy_of(m.hits, m.shots))} ·{' '}
                  <time dateTime={m.finished_at}>{format_date(m.finished_at)}</time>
                </div>
              </div>
              <button type="button" data-testid="history-export" className="btn" disabled={exporting === m.id} onClick={() => void do_export(m.id)}>
                {exporting === m.id ? 'Exportando…' : 'Exportar a bitácora'}
              </button>
            </li>
          ))}
        </ul>
      )}

      {export_error && (
        <p data-testid="history-action-error" role="alert" className="text-xs text-alert-400">
          {export_error}
        </p>
      )}

      {state === 'ready' && cursor && (
        <button type="button" data-testid="history-load-more" className="btn self-center" disabled={more_busy} onClick={() => void load_more()}>
          {more_busy ? 'Cargando…' : 'Cargar más'}
        </button>
      )}
    </main>
  );
}
