import { useState, type FormEvent } from 'react';
import GeneralAvatar from '../../components/GeneralAvatar';
import { use_session } from './AuthProvider';
import { Field, FormError, FormNotice, PasswordMeter, Spinner } from './ui_parts';
import { normalize_usuario, validate_clave } from './validation';

function random_seed(): string {
  return `general-${Math.random().toString(36).slice(2, 8)}`;
}

/** Perfil del jugador: usuario, código de amigo, general, clave, cierre de sesión y borrado de cuenta. */
export default function ProfilePage({ on_close }: { on_close?: () => void }) {
  const session = use_session();
  const profile = session.profile;

  if (!profile) return null;

  return (
    <section data-testid="profile-page" className="mx-auto w-full max-w-md space-y-4" aria-label="Perfil del jugador">
      <IdentityPanel usuario={profile.usuario} friend_code={profile.friend_code} incomplete={session.profile_incomplete} on_close={on_close} />
      <GeneralPanel seed={profile.general_seed} />
      <PasswordPanel usuario={profile.usuario} />
      <SessionPanel gmail={profile.gmail_enmascarado ?? null} />
      <DeletePanel usuario={profile.usuario} />
    </section>
  );
}

function IdentityPanel({ usuario, friend_code, incomplete, on_close }: { usuario: string; friend_code: string; incomplete: boolean; on_close?: () => void }) {
  const [copied, set_copied] = useState<'si' | 'no' | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(friend_code);
      set_copied('si');
    } catch {
      set_copied('no');
    }
  }

  return (
    <div className="panel">
      <h2 className="panel-title">Mi perfil</h2>
      <div className="space-y-3 p-4">
        <p className="text-xs uppercase tracking-wider text-radar-400">Usuario</p>
        <p data-testid="profile-usuario" className="text-xl text-radar-300">
          {usuario}
        </p>
        <p className="text-xs uppercase tracking-wider text-radar-400">Código de amigo</p>
        <div className="flex items-center gap-2">
          <code data-testid="profile-friend-code" className="flex-1 rounded border border-radar-600 bg-radar-950 px-3 py-2 text-lg tracking-[0.3em]">
            {friend_code || '—'}
          </code>
          <button type="button" data-testid="profile-copy-code" className="btn" onClick={copy} disabled={!friend_code}>
            Copiar
          </button>
        </div>
        {copied && (
          <p data-testid="profile-copy-msg" role="status" className="text-xs text-radar-400">
            {copied === 'si' ? 'Código copiado.' : 'No se pudo copiar; selecciónalo a mano.'}
          </p>
        )}
        {incomplete && (
          <p data-testid="profile-incomplete" role="status" className="text-xs text-amber-400">
            No se pudo cargar todo tu perfil desde el servidor. Algunos datos pueden faltar.
          </p>
        )}
        {on_close && (
          <button type="button" data-testid="profile-close" className="btn w-full" onClick={on_close}>
            Volver
          </button>
        )}
      </div>
    </div>
  );
}

function GeneralPanel({ seed }: { seed: string }) {
  const session = use_session();
  const [draft, set_draft] = useState(seed);
  const [saving, set_saving] = useState(false);
  const [msg, set_msg] = useState<{ ok: boolean; text: string } | null>(null);
  const changed = draft.trim() !== seed && draft.trim() !== '';

  async function save() {
    set_saving(true);
    const result = await session.save_general_seed(draft);
    set_saving(false);
    set_msg(result.ok ? { ok: true, text: 'General guardado.' } : { ok: false, text: result.message });
  }

  return (
    <div className="panel">
      <h2 className="panel-title">Mi general</h2>
      <div className="space-y-3 p-4">
        <div className="flex justify-center">
          <GeneralAvatar seed={draft.trim() || seed} level={2} label={`General de ${session.usuario ?? 'jugador'}`} size={110} testid="profile-general" />
        </div>
        <Field
          id="profile-seed"
          testid="profile-seed-input"
          label="Semilla del general"
          value={draft}
          maxLength={40}
          onChange={(e) => {
            set_draft(e.target.value);
            set_msg(null);
          }}
        />
        <div className="grid grid-cols-2 gap-2">
          <button type="button" data-testid="profile-seed-random" className="btn" onClick={() => set_draft(random_seed())}>
            Aleatorio
          </button>
          <button type="button" data-testid="profile-seed-save" className="btn" disabled={!changed || saving} onClick={save}>
            {saving ? <Spinner>Guardando…</Spinner> : 'Guardar'}
          </button>
        </div>
        {msg && (msg.ok ? <FormNotice message={msg.text} testid="profile-seed-msg" /> : <FormError message={msg.text} testid="profile-seed-msg" />)}
      </div>
    </div>
  );
}

function PasswordPanel({ usuario }: { usuario: string }) {
  const session = use_session();
  const [actual, set_actual] = useState('');
  const [nueva, set_nueva] = useState('');
  const [error, set_error] = useState<string | null>(null);
  const [ok, set_ok] = useState<string | null>(null);
  const [loading, set_loading] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    set_ok(null);
    set_error(null);
    if (actual === '') return set_error('Escribe tu clave actual.');
    const v = validate_clave(nueva, usuario);
    if (!v.ok) return set_error(v.message);
    set_loading(true);
    const result = await session.change_password(actual, nueva);
    set_loading(false);
    if (result.ok) {
      set_actual('');
      set_nueva('');
      set_ok('Clave cambiada. Se cerraron tus otras sesiones.');
    } else {
      set_error(result.message);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="panel" aria-busy={loading} data-testid="profile-pass-form">
      <h2 className="panel-title">Cambiar clave</h2>
      <div className="space-y-3 p-4">
        <Field id="profile-pass-actual" testid="profile-pass-actual" label="Clave actual" type="password" autoComplete="current-password" value={actual} onChange={(e) => set_actual(e.target.value)} disabled={loading} />
        <Field id="profile-pass-nueva" testid="profile-pass-nueva" label="Clave nueva" type="password" autoComplete="new-password" value={nueva} onChange={(e) => set_nueva(e.target.value)} disabled={loading} />
        <PasswordMeter clave={nueva} usuario={usuario} testid="profile-pass-reglas" />
        <FormError message={error} testid="profile-pass-error" />
        <FormNotice message={ok} testid="profile-pass-msg" />
        <button type="submit" data-testid="profile-pass-submit" className="btn w-full" disabled={loading}>
          {loading ? <Spinner>Cambiando…</Spinner> : 'Cambiar clave'}
        </button>
      </div>
    </form>
  );
}

function SessionPanel({ gmail }: { gmail: string | null }) {
  const session = use_session();
  const [loading, set_loading] = useState(false);
  const [error, set_error] = useState<string | null>(null);

  async function everywhere() {
    set_loading(true);
    set_error(null);
    const result = await session.sign_out_everywhere();
    if (!result.ok) {
      set_loading(false);
      set_error(result.message);
    }
  }

  return (
    <div className="panel">
      <h2 className="panel-title">Sesión y recuperación</h2>
      <div className="space-y-3 p-4">
        {gmail ? (
          <p data-testid="profile-gmail" className="text-sm text-radar-300">
            Gmail vinculado: {gmail}
          </p>
        ) : (
          <>
            <p data-testid="profile-gmail-aviso" className="rounded border border-amber-400/50 bg-amber-400/10 px-3 py-2 text-xs text-amber-400">
              Sin Gmail vinculado no podrás recuperar tu clave si la olvidas.
            </p>
            <button type="button" data-testid="profile-gmail-link" className="btn w-full" disabled title="Próximamente">
              Vincular Gmail · próximamente
            </button>
          </>
        )}
        <button type="button" data-testid="profile-logout" className="btn w-full" onClick={() => session.sign_out()} disabled={loading}>
          Cerrar sesión
        </button>
        <button type="button" data-testid="profile-logout-all" className="btn w-full" onClick={everywhere} disabled={loading}>
          {loading ? <Spinner>Cerrando…</Spinner> : 'Cerrar sesión en todos los dispositivos'}
        </button>
        <FormError message={error} testid="profile-logout-error" />
      </div>
    </div>
  );
}

function DeletePanel({ usuario }: { usuario: string }) {
  const session = use_session();
  const [open, set_open] = useState(false);
  const [typed, set_typed] = useState('');
  const [clave, set_clave] = useState('');
  const [error, set_error] = useState<string | null>(null);
  const [loading, set_loading] = useState(false);
  const matches = normalize_usuario(typed) === usuario;

  function close() {
    set_open(false);
    set_typed('');
    set_clave('');
    set_error(null);
  }

  async function confirm(event: FormEvent) {
    event.preventDefault();
    if (!matches || clave === '') return;
    set_loading(true);
    set_error(null);
    const result = await session.delete_account(typed, clave);
    if (!result.ok) {
      set_loading(false);
      set_error(result.message);
    }
  }

  return (
    <div className="panel border-alert-500/60">
      <h2 className="panel-title text-alert-400">Zona de peligro</h2>
      <div className="space-y-3 p-4">
        {!open ? (
          <button type="button" data-testid="profile-delete-open" className="btn btn-danger w-full" onClick={() => set_open(true)}>
            Borrar mi cuenta
          </button>
        ) : (
          <form onSubmit={confirm} noValidate data-testid="delete-dialog" role="alertdialog" aria-label="Confirmar borrado de cuenta" className="space-y-3" aria-busy={loading}>
            <p className="text-sm text-alert-400">Se borrarán tu cuenta y todos tus datos. No se puede deshacer.</p>
            <Field id="delete-usuario" testid="delete-usuario" label={`Escribe tu usuario («${usuario}») para confirmar`} value={typed} onChange={(e) => set_typed(e.target.value)} autoCapitalize="none" spellCheck={false} disabled={loading} />
            <Field id="delete-clave" testid="delete-clave" label="Clave actual" type="password" autoComplete="current-password" value={clave} onChange={(e) => set_clave(e.target.value)} disabled={loading} />
            <FormError message={error} testid="delete-error" />
            <div className="grid grid-cols-2 gap-2">
              <button type="button" data-testid="delete-cancel" className="btn" onClick={close} disabled={loading}>
                Cancelar
              </button>
              <button type="submit" data-testid="delete-confirm" className="btn btn-danger" disabled={!matches || clave === '' || loading}>
                {loading ? <Spinner>Borrando…</Spinner> : 'Borrar para siempre'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
