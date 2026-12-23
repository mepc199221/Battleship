import { useState, type FormEvent } from 'react';
import { use_session, type action_result } from './AuthProvider';
import { Field, FormError, PasswordMeter, Spinner, use_countdown } from './ui_parts';
import { validate_clave, validate_usuario } from './validation';

type tab = 'entrar' | 'registro';

/** Pantalla de acceso: pestañas «Entrar» y «Crear cuenta». Solo usa usuario y clave. */
export default function LoginPage({ initial_tab = 'entrar', on_cancel }: { initial_tab?: tab; on_cancel?: () => void }) {
  const session = use_session();
  const [tab, set_tab] = useState<tab>(initial_tab);
  const [usuario, set_usuario] = useState('');
  const [clave, set_clave] = useState('');
  const [usuario_error, set_usuario_error] = useState<string | null>(null);
  const [clave_error, set_clave_error] = useState<string | null>(null);
  const [form_error, set_form_error] = useState<string | null>(null);
  const [loading, set_loading] = useState(false);
  const [wait, set_wait] = use_countdown(null);

  const registering = tab === 'registro';

  function change_tab(next: tab) {
    set_tab(next);
    set_usuario_error(null);
    set_clave_error(null);
    set_form_error(null);
  }

  function show_failure(result: Extract<action_result, { ok: false }>) {
    set_form_error(result.message);
    if (result.retry_in) set_wait(result.retry_in);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (loading || wait > 0) return;
    set_form_error(null);
    if (registering) {
      const u = validate_usuario(usuario);
      const c = validate_clave(clave, usuario);
      set_usuario_error(u.ok ? null : u.message);
      set_clave_error(c.ok ? null : c.message);
      if (!u.ok || !c.ok) return;
    } else {
      // En el acceso solo se exige que haya algo escrito: nunca se orienta sobre qué usuarios existen.
      const empty = usuario.trim() === '' || clave === '';
      set_usuario_error(usuario.trim() === '' ? 'Escribe tu usuario.' : null);
      set_clave_error(clave === '' ? 'Escribe tu clave.' : null);
      if (empty) return;
    }
    set_loading(true);
    const result = registering ? await session.sign_up(usuario, clave) : await session.sign_in(usuario, clave);
    set_loading(false);
    if (!result.ok) show_failure(result);
  }

  const blocked = loading || wait > 0;

  return (
    <section data-testid="auth-screen" className="panel mx-auto w-full max-w-md" aria-label="Acceso a cuenta">
      <h2 className="panel-title">Acceso online</h2>
      <div className="space-y-4 p-4">
        <div role="tablist" className="grid grid-cols-2 gap-2">
          <button
            type="button"
            role="tab"
            aria-selected={!registering}
            data-testid="auth-tab-entrar"
            className={`btn ${!registering ? 'bg-radar-600' : ''}`}
            onClick={() => change_tab('entrar')}
          >
            Entrar
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={registering}
            data-testid="auth-tab-registro"
            className={`btn ${registering ? 'bg-radar-600' : ''}`}
            onClick={() => change_tab('registro')}
          >
            Crear cuenta
          </button>
        </div>

        <form onSubmit={submit} noValidate className="space-y-3" aria-busy={loading} data-testid={registering ? 'form-registro' : 'form-entrar'}>
          <Field
            id="auth-usuario"
            testid="auth-usuario"
            label="Usuario"
            value={usuario}
            onChange={(e) => set_usuario(e.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={registering ? 40 : 60}
            placeholder={registering ? '3-14: letras, números y _' : 'tu usuario'}
            disabled={loading}
            error={usuario_error}
          />
          <Field
            id="auth-clave"
            testid="auth-clave"
            label="Clave"
            type="password"
            value={clave}
            onChange={(e) => set_clave(e.target.value)}
            autoComplete={registering ? 'new-password' : 'current-password'}
            placeholder={registering ? 'Mínimo 8 caracteres' : 'tu clave'}
            disabled={loading}
            error={clave_error}
          />

          {registering && (
            <>
              <PasswordMeter clave={clave} usuario={usuario} testid="auth-clave-reglas" />
              <div
                data-testid="auth-antibot-slot"
                className="rounded border border-dashed border-radar-600 px-3 py-2 text-xs text-radar-300/70"
              >
                Verificación anti-bots (Cloudflare Turnstile): espacio reservado, se activará con el servidor.
              </div>
              <p data-testid="auth-aviso-gmail" className="rounded border border-amber-400/50 bg-amber-400/10 px-3 py-2 text-xs text-amber-400">
                Sin Gmail vinculado no podrás recuperar tu clave si la olvidas. Anótala en un lugar seguro.
              </p>
            </>
          )}

          <FormError message={form_error} testid="auth-error" />
          {wait > 0 && (
            <p data-testid="auth-retry" data-seconds={wait} role="status" className="text-sm text-amber-400">
              Podrás intentarlo de nuevo en {wait} s.
            </p>
          )}

          <button type="submit" data-testid="auth-submit" className="btn w-full py-2.5" disabled={blocked}>
            {loading ? <Spinner>{registering ? 'Creando cuenta…' : 'Entrando…'}</Spinner> : registering ? 'Crear cuenta' : 'Entrar'}
          </button>
        </form>

        <div className="space-y-1 border-t border-radar-600 pt-3">
          <button type="button" data-testid="auth-google-btn" className="btn w-full" disabled title="Próximamente">
            Entrar con Google · próximamente
          </button>
          <p className="text-center text-xs text-radar-300/60">Podrás vincular tu Gmail más adelante.</p>
        </div>

        <p className="text-center text-xs text-radar-300/70">Para jugar contra la computadora o en versus local no necesitas cuenta.</p>
        {on_cancel && (
          <button type="button" data-testid="auth-cancel" className="btn w-full" onClick={on_cancel}>
            Seguir sin cuenta
          </button>
        )}
      </div>
    </section>
  );
}
