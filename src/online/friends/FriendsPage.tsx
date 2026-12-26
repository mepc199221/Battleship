import { mensaje_amistad, whatsapp_url } from '../share';
import { useState } from 'react';
import GeneralAvatar from '../../components/GeneralAvatar';
import AddFriendForm from './AddFriendForm';
import FriendRow from './FriendRow';
import {
  block_user,
  cancel_request,
  friend_error_message,
  invite_link,
  remove_friend,
  respond_request,
  unblock_user,
} from './friends_api';
import type { presence_source } from './presence_source';
import type { friend, friend_status } from './types';
import { use_friends } from './use_friends';
import { use_presence } from './use_presence';

export interface friends_page_props {
  presence: presence_source;
  /** Reta a un amigo. La sala la crea otro módulo. */
  on_challenge: (friend_id: string) => void;
  on_back?: () => void;
}

type confirm = { kind: 'remove' | 'block'; user: friend } | null;

export default function FriendsPage({ presence, on_challenge, on_back }: friends_page_props) {
  const { data, load, error, reload } = use_friends();
  const snapshot = use_presence(presence);
  const [busy, set_busy] = useState(false);
  const [confirming, set_confirming] = useState<confirm>(null);
  const [notice, set_notice] = useState('');
  const [action_error, set_action_error] = useState('');

  const has_realtime = snapshot.connection === 'connected';
  const status_of = (id: string): friend_status | null =>
    has_realtime ? snapshot.statuses[id] ?? 'offline' : null;

  async function run(action: () => Promise<unknown>, done = '') {
    set_busy(true);
    set_action_error('');
    set_notice('');
    try {
      await action();
      set_notice(done);
      await reload(true);
    } catch (e) {
      set_action_error(friend_error_message(e));
    } finally {
      set_busy(false);
      set_confirming(null);
    }
  }

  async function copy_link() {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(invite_link(data.my_code));
      set_notice('Enlace de invitación copiado');
    } catch {
      set_notice(`Copia este enlace: ${invite_link(data.my_code)}`);
    }
  }

  const can_challenge = (s: friend_status | null) => s === null || s === 'online' || s === 'away';
  const friends = data?.friends ?? [];
  const sorted = [...friends].sort((a, b) => {
    const order: Record<friend_status, number> = { online: 0, away: 1, in_game: 2, offline: 3 };
    const sa = status_of(a.user_id) ?? 'offline';
    const sb = status_of(b.user_id) ?? 'offline';
    return order[sa] - order[sb] || a.nickname.localeCompare(b.nickname);
  });

  return (
    <main data-testid="friends-screen" className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-3 sm:p-4">
      <header className="flex items-center justify-between gap-2">
        <h1 className="text-lg uppercase tracking-[0.25em] text-radar-300">Amigos</h1>
        {on_back && (
          <button type="button" data-testid="friends-back" className="btn" onClick={on_back}>
            Volver
          </button>
        )}
      </header>

      {load === 'loading' && (
        <p data-testid="friends-loading" role="status" className="panel p-4 text-center text-sm text-radar-400">
          Cargando amigos…
        </p>
      )}

      {load === 'error' && (
        <div data-testid="friends-error" role="alert" className="panel space-y-3 p-4 text-center">
          <p className="text-sm text-alert-400">{error}</p>
          <button type="button" data-testid="friends-retry" className="btn" onClick={() => void reload()}>
            Reintentar
          </button>
        </div>
      )}

      {load === 'ready' && data && (
        <>
          <section className="panel p-3" aria-label="Mi código">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="text-radar-400">
                Tu código: <strong data-testid="my-friend-code" className="tracking-widest text-amber-400">{data.my_code}</strong>
              </span>
              <div className="flex flex-wrap gap-2">
                <a
                  data-testid="whatsapp-invite-link"
                  href={whatsapp_url(mensaje_amistad(invite_link(data.my_code)))}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn"
                >
                  Invitar por WhatsApp
                </a>
                <button type="button" data-testid="copy-invite-link" className="btn" onClick={() => void copy_link()}>
                  Copiar enlace de invitación
                </button>
              </div>
            </div>
          </section>

          <AddFriendForm on_added={() => void reload(true)} />

          {(notice || action_error) && (
            <p
              data-testid={action_error ? 'friends-action-error' : 'friends-notice'}
              role={action_error ? 'alert' : 'status'}
              className={`text-xs ${action_error ? 'text-alert-400' : 'text-radar-400'}`}
            >
              {action_error || notice}
            </p>
          )}

          {!has_realtime && (
            <p data-testid="presence-unavailable" role="status" className="text-xs text-amber-400">
              Los estados en tiempo real no están disponibles ahora. Tu lista sigue funcionando.
            </p>
          )}

          {data.incoming.length > 0 && (
            <section aria-label="Solicitudes recibidas" data-testid="requests-incoming" className="space-y-2">
              <h2 className="text-xs uppercase tracking-[0.25em] text-radar-400">Solicitudes recibidas ({data.incoming.length})</h2>
              <ul className="space-y-2">
                {data.incoming.map((r) => (
                  <li key={r.id} data-testid="request-in" data-user={r.user.user_id} className="panel flex flex-wrap items-center gap-3 p-3">
                    <GeneralAvatar seed={r.user.general_seed} level={1} label={`General de ${r.user.nickname}`} size={40} />
                    <span className="min-w-0 flex-1 truncate text-sm font-bold uppercase text-radar-300">{r.user.nickname}</span>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" data-testid="request-accept" className="btn" disabled={busy} onClick={() => void run(() => respond_request(r.id, true), `Ahora eres amigo de ${r.user.nickname}`)}>
                        Aceptar
                      </button>
                      <button type="button" data-testid="request-reject" className="btn" disabled={busy} onClick={() => void run(() => respond_request(r.id, false))}>
                        Rechazar
                      </button>
                      <button type="button" data-testid="request-block" className="btn btn-danger" disabled={busy} onClick={() => set_confirming({ kind: 'block', user: r.user })}>
                        Bloquear
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {data.outgoing.length > 0 && (
            <section aria-label="Solicitudes enviadas" data-testid="requests-outgoing" className="space-y-2">
              <h2 className="text-xs uppercase tracking-[0.25em] text-radar-400">Solicitudes enviadas ({data.outgoing.length})</h2>
              <ul className="space-y-2">
                {data.outgoing.map((r) => (
                  <li key={r.id} data-testid="request-out" data-user={r.user.user_id} className="panel flex flex-wrap items-center gap-3 p-3">
                    <GeneralAvatar seed={r.user.general_seed} level={1} label={`General de ${r.user.nickname}`} size={40} />
                    <span className="min-w-0 flex-1 truncate text-sm font-bold uppercase text-radar-300">{r.user.nickname}</span>
                    <span className="text-xs text-radar-400">Pendiente</span>
                    <button type="button" data-testid="request-cancel" className="btn" disabled={busy} onClick={() => void run(() => cancel_request(r.id))}>
                      Cancelar
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-label="Mis amigos" className="space-y-2">
            <h2 className="text-xs uppercase tracking-[0.25em] text-radar-400">Mis amigos ({friends.length})</h2>
            {friends.length === 0 ? (
              <p data-testid="friends-empty" className="panel p-4 text-center text-sm text-radar-400">
                Aún no tienes amigos. Comparte tu código o tu enlace, o agrega a alguien arriba.
              </p>
            ) : (
              <ul data-testid="friends-list" className="space-y-2">
                {sorted.map((f) => {
                  const s = status_of(f.user_id);
                  return (
                    <FriendRow
                      key={f.user_id}
                      friend={f}
                      status={s}
                      can_challenge={can_challenge(s)}
                      busy={busy}
                      on_challenge={() => on_challenge(f.user_id)}
                      on_remove={() => set_confirming({ kind: 'remove', user: f })}
                      on_block={() => set_confirming({ kind: 'block', user: f })}
                    />
                  );
                })}
              </ul>
            )}
          </section>

          {data.blocked.length > 0 && (
            <section aria-label="Bloqueados" data-testid="blocked-list" className="space-y-2">
              <h2 className="text-xs uppercase tracking-[0.25em] text-radar-400">Bloqueados ({data.blocked.length})</h2>
              <ul className="space-y-2">
                {data.blocked.map((u) => (
                  <li key={u.user_id} data-testid="blocked-row" className="panel flex items-center gap-3 p-3">
                    <span className="min-w-0 flex-1 truncate text-sm uppercase text-radar-400">{u.nickname}</span>
                    <button type="button" data-testid="unblock" className="btn" disabled={busy} onClick={() => void run(() => unblock_user(u.user_id))}>
                      Desbloquear
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {confirming && (
        <div role="alertdialog" aria-modal="true" aria-labelledby="friends-confirm-text" data-testid="friends-confirm" className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 sm:items-center">
          <div className="panel w-full max-w-sm space-y-3 p-4">
            <p id="friends-confirm-text" className="text-sm text-radar-300">
              {confirming.kind === 'remove'
                ? `¿Eliminar a ${confirming.user.nickname} de tus amigos?`
                : `¿Bloquear a ${confirming.user.nickname}? Se eliminará la amistad y no podrá enviarte solicitudes.`}
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" data-testid="friends-confirm-no" className="btn" onClick={() => set_confirming(null)}>
                Cancelar
              </button>
              <button
                type="button"
                data-testid="friends-confirm-yes"
                className="btn btn-danger"
                disabled={busy}
                onClick={() => void run(() => (confirming.kind === 'remove' ? remove_friend(confirming.user.user_id) : block_user(confirming.user.user_id)))}
              >
                {confirming.kind === 'remove' ? 'Eliminar' : 'Bloquear'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
