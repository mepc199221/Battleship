import { useState, type FormEvent } from 'react';
import { friend_error_message, normalize_target, send_friend_request } from './friends_api';

interface add_friend_form_props {
  on_added: () => void;
}

/** «Agregar amigo» por código, apodo o enlace de invitación pegado. */
export default function AddFriendForm({ on_added }: add_friend_form_props) {
  const [value, set_value] = useState('');
  const [busy, set_busy] = useState(false);
  const [message, set_message] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const target = normalize_target(value);
    if (!target) {
      set_message({ kind: 'error', text: 'Escribe un código, un apodo o pega un enlace de invitación' });
      return;
    }
    set_busy(true);
    set_message(null);
    try {
      const result = await send_friend_request(target);
      set_message({ kind: 'ok', text: result === 'accepted' ? '¡Ya son amigos!' : 'Solicitud enviada' });
      set_value('');
      on_added();
    } catch (err) {
      set_message({ kind: 'error', text: friend_error_message(err) });
    } finally {
      set_busy(false);
    }
  }

  return (
    <form data-testid="add-friend-form" onSubmit={submit} className="panel p-3" noValidate>
      <label htmlFor="add-friend-input" className="mb-2 block text-xs uppercase tracking-[0.2em] text-radar-400">
        Agregar amigo
      </label>
      <div className="flex gap-2">
        <input
          id="add-friend-input"
          data-testid="add-friend-input"
          value={value}
          onChange={(e) => set_value(e.target.value)}
          placeholder="Código, apodo o enlace"
          autoComplete="off"
          autoCapitalize="none"
          maxLength={200}
          className="min-w-0 flex-1 rounded border border-radar-600 bg-radar-950 px-3 py-1.5 text-sm text-radar-300 placeholder:text-radar-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-radar-400"
        />
        <button type="submit" data-testid="add-friend-submit" className="btn" disabled={busy}>
          {busy ? 'Enviando…' : 'Enviar'}
        </button>
      </div>
      {message && (
        <p
          data-testid="add-friend-message"
          data-kind={message.kind}
          role={message.kind === 'error' ? 'alert' : 'status'}
          className={`mt-2 text-xs ${message.kind === 'error' ? 'text-alert-400' : 'text-radar-400'}`}
        >
          {message.text}
        </p>
      )}
    </form>
  );
}
