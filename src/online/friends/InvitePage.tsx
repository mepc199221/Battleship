import { useEffect, useState } from 'react';
import GeneralAvatar from '../../components/GeneralAvatar';
import { friend_error_message, get_invite, pending_invite, send_friend_request } from './friends_api';
import type { invite_info } from './types';

export interface invite_page_props {
  /** Código de `/invitar/<código>`. */
  code: string;
  signed_in: boolean;
  /** Lleva a iniciar sesión; el código queda guardado para volver a esta invitación. */
  on_login_required: () => void;
  on_done: () => void;
}

/** Destino de `/invitar/<código>`: sin sesión pide iniciar sesión; con sesión muestra a quien invita. */
export default function InvitePage({ code, signed_in, on_login_required, on_done }: invite_page_props) {
  const [info, set_info] = useState<invite_info | null>(null);
  const [state, set_state] = useState<'loading' | 'ready' | 'error' | 'sent'>('loading');
  const [message, set_message] = useState('');

  useEffect(() => {
    if (!signed_in) {
      pending_invite.save(code);
      return;
    }
    let alive = true;
    set_state('loading');
    get_invite(code)
      .then((i) => {
        if (!alive) return;
        set_info(i);
        set_state('ready');
      })
      .catch((e) => {
        if (!alive) return;
        set_message(friend_error_message(e));
        set_state('error');
      });
    return () => {
      alive = false;
    };
  }, [code, signed_in]);

  async function accept() {
    try {
      const result = await send_friend_request(code);
      pending_invite.clear();
      set_message(result === 'accepted' ? '¡Ya son amigos!' : 'Solicitud enviada');
      set_state('sent');
    } catch (e) {
      set_message(friend_error_message(e));
      set_state('error');
    }
  }

  if (!signed_in) {
    return (
      <main data-testid="invite-screen" className="mx-auto w-full max-w-md p-4">
        <div className="panel space-y-3 p-4 text-center">
          <p data-testid="invite-login-required" className="text-sm text-radar-300">
            Te invitaron a Batalla Naval. Inicia sesión para ver quién te invita y volver aquí.
          </p>
          <button type="button" data-testid="invite-login" className="btn" onClick={on_login_required}>
            Iniciar sesión
          </button>
        </div>
      </main>
    );
  }

  return (
    <main data-testid="invite-screen" className="mx-auto w-full max-w-md p-4">
      <div className="panel space-y-3 p-4 text-center">
        {state === 'loading' && <p data-testid="invite-loading" role="status" className="text-sm text-radar-400">Buscando la invitación…</p>}
        {state === 'ready' && info && (
          <>
            <div className="flex justify-center">
              <GeneralAvatar seed={info.general_seed} level={1} label={`General de ${info.nickname}`} size={72} />
            </div>
            <p className="text-sm text-radar-300">
              <strong data-testid="invite-nickname" className="uppercase text-amber-400">{info.nickname}</strong> te invita a ser su amigo
            </p>
            <button type="button" data-testid="invite-accept" className="btn" onClick={() => void accept()}>
              Enviar solicitud
            </button>
          </>
        )}
        {state === 'sent' && (
          <>
            <p data-testid="invite-sent" role="status" className="text-sm text-radar-300">{message}</p>
            <button type="button" data-testid="invite-done" className="btn" onClick={on_done}>
              Ir a mis amigos
            </button>
          </>
        )}
        {state === 'error' && (
          <>
            <p data-testid="invite-error" role="alert" className="text-sm text-alert-400">{message}</p>
            <button type="button" data-testid="invite-done" className="btn" onClick={on_done}>
              Ir a mis amigos
            </button>
          </>
        )}
      </div>
    </main>
  );
}
