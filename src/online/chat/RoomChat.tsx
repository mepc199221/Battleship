import { useCallback, useEffect, useRef, useState } from 'react';
import { play_chat_ping } from '../../services/sound_engine';
import type { room_events_source } from '../rooms/room_events';
import { error_code, error_message, is_network_error } from '../rooms/errors';
import type { chat_client } from './chat_client';
import { emojis, is_muted, quick_messages, remaining_chars, report_reasons, set_muted, wait_seconds } from './chat_rules';
import { chat_max_length, type chat_message } from './types';

export interface room_chat_props {
  code: string;
  /** Id del jugador local (distingue «mío» de «rival»). */
  me_id: string;
  client: chat_client;
  events: room_events_source;
  /** Nombre del rival para el título y el silencio. */
  opponent_name?: string | null;
  /** Empieza plegado (útil durante la batalla en móvil). */
  default_collapsed?: boolean;
}

type load_state = 'loading' | 'ready' | 'error';

/** Mezcla por id (sin duplicados) y ordena por hora de llegada; conserva los últimos 50. */
export function merge_messages(current: chat_message[], incoming: chat_message[]): chat_message[] {
  const by_id = new Map(current.map((m) => [m.id, m]));
  for (const m of incoming) by_id.set(m.id, m);
  const all = [...by_id.values()];
  const order = new Map<string, number>();
  [...current, ...incoming].forEach((m, i) => order.has(m.id) || order.set(m.id, i));
  all.sort((a, b) => a.created_at.localeCompare(b.created_at) || (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  return all.slice(-50);
}

/**
 * Chat de sala. El texto de los mensajes se pinta SIEMPRE como nodo de texto de React (nunca como HTML):
 * `<img onerror=…>` se ve tal cual. Silenciar es local; reportar llama a la API.
 */
export default function RoomChat({ code, me_id, client, events, opponent_name, default_collapsed = false }: room_chat_props) {
  const [messages, set_messages] = useState<chat_message[]>([]);
  const [load, set_load] = useState<load_state>('loading');
  const [offline, set_offline] = useState(false);
  const [text, set_text] = useState('');
  const [sending, set_sending] = useState(false);
  const [notice, set_notice] = useState<string | null>(null);
  const [emoji_open, set_emoji_open] = useState(false);
  const [collapsed, set_collapsed] = useState(default_collapsed);
  const [muted, set_muted_state] = useState(() => is_muted(code));
  const [report_target, set_report_target] = useState<string | null>(null);
  const [report_reason, set_report_reason] = useState<string>(report_reasons[0]);
  const [report_status, set_report_status] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [report_error, set_report_error] = useState<string | null>(null);
  const list_ref = useRef<HTMLDivElement>(null);
  const alive = useRef(true);
  const [unread, set_unread] = useState(0);
  /** Ids ya vistos: el historial inicial, mis mensajes y los silenciados no suenan ni cuentan como nuevos. */
  const seen = useRef(new Set<string>());
  const history_loaded = useRef(false);
  const collapsed_ref = useRef(default_collapsed);
  const muted_ref = useRef(muted);
  const loading_history = useRef(false);
  const history_again = useRef(false);

  /** Registra mensajes entrantes; suena y suma «sin leer» solo por mensajes nuevos del otro jugador no silenciados. */
  const notify = useCallback(
    (incoming: chat_message[], initial: boolean) => {
      let fresh = 0;
      for (const m of incoming) {
        if (seen.current.has(m.id)) continue;
        seen.current.add(m.id);
        if (!initial && m.sender_id !== me_id && !muted_ref.current) fresh++;
      }
      if (fresh === 0) return;
      play_chat_ping();
      if (collapsed_ref.current) set_unread((n) => n + fresh);
    },
    [me_id],
  );

  const load_history = useCallback(async () => {
    if (loading_history.current) {
      history_again.current = true; // sin peticiones en paralelo: repite al terminar
      return;
    }
    loading_history.current = true;
    try {
      const history = await client.history(code);
      if (!alive.current) return;
      notify(history, !history_loaded.current);
      history_loaded.current = true;
      set_messages((current) => merge_messages(current, history));
      set_load('ready');
      set_offline(false);
    } catch (e) {
      if (!alive.current) return;
      if (is_network_error(e)) set_offline(true);
      set_load((previous) => (previous === 'ready' ? 'ready' : 'error'));
    } finally {
      loading_history.current = false;
      if (history_again.current && alive.current) {
        history_again.current = false;
        void load_history();
      }
    }
  }, [client, code, notify]);

  useEffect(() => {
    alive.current = true;
    set_muted_state(is_muted(code));
    void load_history();
    const unsubscribe = events.subscribe(code, (event) => {
      if (event.type === 'chat') {
        notify([event.message], false);
        set_messages((current) => merge_messages(current, [event.message]));
        set_load('ready');
      } else if (event.type === 'resync') {
        void load_history();
      }
    });
    return () => {
      alive.current = false;
      unsubscribe();
    };
  }, [code, events, client, load_history, notify]);

  useEffect(() => {
    collapsed_ref.current = collapsed;
    if (!collapsed) set_unread(0);
  }, [collapsed]);
  useEffect(() => {
    muted_ref.current = muted;
  }, [muted]);

  useEffect(() => {
    const el = list_ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, collapsed, muted]);

  const send = async (body: string): Promise<boolean> => {
    const trimmed = body.trim();
    if (!trimmed) {
      set_notice('Escriba algo antes de enviar.');
      return false;
    }
    if (trimmed.length > chat_max_length) {
      set_notice('El mensaje supera los 280 caracteres.');
      return false;
    }
    if (sending) return false;
    set_sending(true);
    set_notice(null);
    try {
      const { message } = await client.send(code, trimmed);
      seen.current.add(message.id);
      if (!alive.current) return true;
      set_messages((current) => merge_messages(current, [message]));
      set_offline(false);
      return true;
    } catch (e) {
      if (!alive.current) return false;
      if (is_network_error(e)) {
        set_offline(true);
        set_notice('Sin conexión: el mensaje no se envió.');
      } else if (error_code(e) === 'rate_limited') {
        set_notice(`Va demasiado rápido: espere ${(e as { retry_after_s?: number }).retry_after_s ?? wait_seconds((e as Error).message)} s.`);
      } else {
        set_notice(error_message(e));
      }
      return false;
    } finally {
      if (alive.current) set_sending(false);
    }
  };

  const submit = async () => {
    if (await send(text)) set_text('');
  };

  const toggle_mute = () => {
    const next = !muted;
    set_muted(code, next);
    set_muted_state(next);
  };

  const submit_report = async (message_id: string) => {
    set_report_status('sending');
    set_report_error(null);
    try {
      await client.report(code, message_id, report_reason);
      set_report_status('sent');
    } catch (e) {
      set_report_status('error');
      set_report_error(error_message(e));
    }
  };

  const open_report = (id: string) => {
    set_report_target(id);
    set_report_status('idle');
    set_report_error(null);
  };

  const visible = messages.filter((m) => !(muted && m.sender_id !== me_id));
  const left = remaining_chars(text);

  return (
    <section data-testid="chat-panel" data-collapsed={collapsed ? 'true' : 'false'} data-muted={muted ? 'true' : 'false'} className="panel min-w-0 text-sm">
      <div className="panel-title flex items-center justify-between gap-2">
        <button type="button" data-testid="chat-collapse" aria-expanded={!collapsed} onClick={() => set_collapsed((c) => !c)} className="text-left uppercase tracking-widest">
          Chat de sala {collapsed ? '▸' : '▾'}
          {unread > 0 && (
            <span data-testid="chat-unread" data-count={unread} role="status" aria-label={`${unread} mensajes sin leer`} className="ml-2 inline-block min-w-[1.25rem] rounded-full bg-amber-400 px-1.5 text-center text-xs font-bold normal-case tracking-normal text-radar-950">
              {unread}
            </span>
          )}
        </button>
        <button type="button" data-testid="chat-mute-toggle" aria-pressed={muted} onClick={toggle_mute} className="rounded border border-radar-600 px-2 py-0.5 text-xs hover:bg-radar-700/50">
          {muted ? `Quitar silencio${opponent_name ? ` a ${opponent_name}` : ''}` : `Silenciar${opponent_name ? ` a ${opponent_name}` : ' al rival'}`}
        </button>
      </div>

      {!collapsed && (
        <div className="space-y-2 p-3">
          {offline && (
            <p data-testid="chat-offline" role="status" className="rounded border border-amber-400/60 px-2 py-1 text-xs text-amber-400">
              Chat sin conexión. Reintentando…
            </p>
          )}
          {muted && (
            <p data-testid="chat-muted-notice" className="rounded border border-radar-600 px-2 py-1 text-xs text-radar-300">
              Rival silenciado en este dispositivo: no verá sus mensajes. Él no recibe ningún aviso.
            </p>
          )}

          <div ref={list_ref} data-testid="chat-messages" aria-live="polite" className="h-40 space-y-1 overflow-y-auto overflow-x-hidden rounded border border-radar-600/60 bg-radar-950/60 p-2">
            {load === 'loading' && (
              <p data-testid="chat-loading" className="text-xs text-radar-400">
                Cargando mensajes…
              </p>
            )}
            {load === 'error' && (
              <p data-testid="chat-load-error" className="text-xs text-alert-400">
                No se pudo cargar el historial.{' '}
                <button type="button" data-testid="chat-retry" className="underline" onClick={() => void load_history()}>
                  Reintentar
                </button>
              </p>
            )}
            {load === 'ready' && visible.length === 0 && (
              <p data-testid="chat-empty" className="text-xs text-radar-400">
                Aún no hay mensajes.
              </p>
            )}
            {visible.map((m) => {
              const mine = m.sender_id === me_id;
              return (
                <div key={m.id} data-testid="chat-message" data-message-id={m.id} data-sender={mine ? 'me' : 'other'} className={`group flex min-w-0 flex-col ${mine ? 'items-end' : 'items-start'}`}>
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-[0.65rem] uppercase tracking-wider text-radar-400">{mine ? 'Usted' : (m.sender_nickname ?? opponent_name ?? 'Rival')}</span>
                    {!mine && (
                      <button
                        type="button"
                        data-testid={`chat-report-${m.id}`}
                        aria-label="Reportar mensaje"
                        className="-my-1.5 inline-flex min-h-[2rem] min-w-[2.75rem] items-center justify-end gap-0.5 px-1 text-[0.6rem] font-normal no-underline text-radar-500 opacity-70 hover:text-radar-300 focus-visible:text-radar-300 focus-visible:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-70 [@media(hover:hover)]:focus-visible:opacity-100"
                        onClick={() => open_report(m.id)}
                      >
                        <span aria-hidden>⚑</span> Reportar
                      </button>
                    )}
                  </div>
                  {/* Texto SIEMPRE como nodo de texto: React lo escapa; nunca HTML. */}
                  <span data-testid="chat-message-body" className={`max-w-full whitespace-pre-wrap break-words rounded px-2 py-1 ${mine ? 'bg-radar-600/50' : 'bg-radar-700/60'}`}>
                    {m.body}
                  </span>
                </div>
              );
            })}
          </div>

          {report_target && (
            <div data-testid="chat-report-dialog" role="dialog" aria-label="Reportar mensaje" className="space-y-2 rounded border border-amber-400/60 p-2">
              {report_status === 'sent' ? (
                <>
                  <p data-testid="chat-report-sent" role="status" className="text-xs text-radar-300">
                    Reporte enviado. Gracias por avisar.
                  </p>
                  <button type="button" data-testid="chat-report-close" className="btn" onClick={() => set_report_target(null)}>
                    Cerrar
                  </button>
                </>
              ) : (
                <>
                  <label className="block text-xs text-radar-300">
                    Motivo
                    <select data-testid="chat-report-reason" value={report_reason} onChange={(e) => set_report_reason(e.target.value)} className="mt-1 w-full rounded border border-radar-600 bg-radar-950 px-2 py-1">
                      {report_reasons.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </label>
                  {report_error && (
                    <p data-testid="chat-report-error" role="alert" className="text-xs text-alert-400">
                      {report_error}
                    </p>
                  )}
                  <div className="flex gap-2">
                    <button type="button" data-testid="chat-report-confirm" className="btn" disabled={report_status === 'sending'} onClick={() => void submit_report(report_target)}>
                      {report_status === 'sending' ? 'Enviando…' : 'Enviar reporte'}
                    </button>
                    <button type="button" data-testid="chat-report-cancel" className="btn btn-danger" onClick={() => set_report_target(null)}>
                      Cancelar
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-1" data-testid="chat-quick">
            {quick_messages.map((q, i) => (
              <button key={q} type="button" data-testid={`chat-quick-${i}`} disabled={sending} onClick={() => void send(q)} className="rounded border border-radar-600 px-2 py-1 text-xs hover:bg-radar-700/50 disabled:opacity-50">
                {q}
              </button>
            ))}
            <button type="button" data-testid="chat-emoji-toggle" aria-expanded={emoji_open} aria-label="Emojis" onClick={() => set_emoji_open((o) => !o)} className="rounded border border-radar-600 px-2 py-1 text-xs hover:bg-radar-700/50">
              😀
            </button>
          </div>
          {emoji_open && (
            <div data-testid="chat-emoji-panel" className="flex flex-wrap gap-1">
              {emojis.map((emoji, i) => (
                <button key={emoji} type="button" data-testid={`chat-emoji-${i}`} aria-label={`Emoji ${emoji}`} onClick={() => set_text((t) => (t + emoji).slice(0, chat_max_length + 20))} className="rounded border border-radar-600 px-2 py-1 text-base hover:bg-radar-700/50">
                  {emoji}
                </button>
              ))}
            </div>
          )}

          {notice && (
            <p data-testid="chat-notice" role="alert" className="text-xs text-amber-400">
              {notice}
            </p>
          )}

          <form
            className="flex items-start gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <div className="min-w-0 flex-1">
              <input
                data-testid="chat-input"
                value={text}
                onChange={(e) => set_text(e.target.value)}
                aria-label="Mensaje para el rival"
                placeholder="Escriba un mensaje…"
                autoComplete="off"
                className="w-full min-w-0 rounded border border-radar-600 bg-radar-950 px-2 py-1.5 text-radar-300 outline-none focus:border-radar-400"
              />
              <div data-testid="chat-counter" data-over={left < 0 ? 'true' : 'false'} className={`mt-0.5 text-right text-xs ${left < 0 ? 'text-alert-400' : 'text-radar-400'}`}>
                {text.length}/{chat_max_length}
              </div>
            </div>
            <button type="submit" data-testid="chat-send" className="btn" disabled={sending}>
              Enviar
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
