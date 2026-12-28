import { useState } from 'react';
import { error_message } from './errors';
import { parse_room_code, type room_client } from './room_client';
import ShareLink from './ShareLink';
import JoinPreview from './JoinPreview';
import RulesBadge from './RulesBadge';
import RulesSelector from './RulesSelector';
import type { room_rules } from './types';

export interface online_lobby_props {
  client: room_client;
  on_enter_room: (code: string) => void;
  on_exit?: () => void;
  /** Error previo a mostrar (p. ej. al abrir un enlace que no se pudo usar). */
  initial_error?: string | null;
}

/** Lobby: crear sala (con enlace para compartir) o unirse por código o enlace. */
export default function OnlineLobby({ client, on_enter_room, on_exit, initial_error = null }: online_lobby_props) {
  const [busy, set_busy] = useState<'create' | 'join' | null>(null);
  const [error, set_error] = useState<string | null>(initial_error);
  const [created, set_created] = useState<string | null>(null);
  const [input, set_input] = useState('');
  const [rules, set_rules] = useState<room_rules>('clasica');
  const [created_rules, set_created_rules] = useState<room_rules>('clasica');
  const [preview, set_preview] = useState<{ code: string; rules: room_rules } | null>(null);

  const create = async () => {
    set_busy('create');
    set_error(null);
    try {
      const { code } = await client.create_room(rules === 'artefactos' ? rules : undefined);
      set_created_rules(rules);
      set_created(code);
    } catch (e) {
      set_error(error_message(e));
    } finally {
      set_busy(null);
    }
  };

  const join = async () => {
    const code = parse_room_code(input);
    if (!code) {
      set_error('Escriba un código de sala válido (letras y números) o pegue el enlace completo.');
      return;
    }
    set_busy('join');
    set_error(null);
    try {
      // La regla se ve antes de unirse: las salas «artefactos» piden confirmar; las clásicas entran como siempre.
      const info = await client.get_room_info(code).catch(() => null);
      if (info?.rules === 'artefactos' && info.joinable) {
        set_preview({ code, rules: info.rules });
        return;
      }
      await client.join_room(code);
      on_enter_room(code);
    } catch (e) {
      set_error(error_message(e));
    } finally {
      set_busy(null);
    }
  };

  const confirm_join = async () => {
    if (!preview) return;
    set_busy('join');
    set_error(null);
    try {
      await client.join_room(preview.code);
      on_enter_room(preview.code);
    } catch (e) {
      set_error(error_message(e));
      set_preview(null);
    } finally {
      set_busy(null);
    }
  };

  if (preview) {
    return <JoinPreview code={preview.code} rules={preview.rules} busy={busy !== null} on_confirm={() => void confirm_join()} on_cancel={() => set_preview(null)} testid_prefix="lobby-join" />;
  }

  return (
    <section data-testid="online-lobby" aria-busy={busy !== null} className="panel mx-auto w-full max-w-lg min-w-0">
      <div className="panel-title">Batalla online — lobby</div>
      <div className="space-y-5 p-4 text-sm">
        {error && (
          <p data-testid="lobby-error" role="alert" className="rounded border border-alert-500 px-3 py-2 text-alert-400">
            {error}
          </p>
        )}

        {created ? (
          <div data-testid="lobby-created" className="space-y-3 rounded border border-radar-600 p-3">
            {created_rules === 'artefactos' && (
              <p className="text-xs">
                <RulesBadge rules={created_rules} testid="lobby-created-rules" />
              </p>
            )}
            <ShareLink code={created} testid_prefix="lobby" />
            <button type="button" data-testid="lobby-enter-room" className="btn w-full" onClick={() => on_enter_room(created)}>
              Entrar a la sala
            </button>
          </div>
        ) : (
          <div className="space-y-3">
          <RulesSelector value={rules} on_change={set_rules} testid_prefix="lobby" disabled={busy !== null} />
          <button type="button" data-testid="lobby-create-room" className="btn w-full" disabled={busy !== null} onClick={() => void create()}>
            {busy === 'create' ? 'Creando sala…' : 'Crear sala'}
          </button>
          </div>
        )}

        <form
          className="space-y-2 border-t border-radar-600 pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            void join();
          }}
        >
          <label htmlFor="lobby-join-input" className="block text-xs uppercase tracking-widest text-radar-400">
            Unirse a una sala
          </label>
          <input
            id="lobby-join-input"
            data-testid="lobby-join-input"
            value={input}
            onChange={(e) => set_input(e.target.value)}
            placeholder="Código o enlace de la sala"
            autoComplete="off"
            className="w-full min-w-0 rounded border border-radar-600 bg-radar-950 px-2 py-2 text-radar-300 outline-none focus:border-radar-400"
          />
          <button type="submit" data-testid="lobby-join-button" className="btn w-full" disabled={busy !== null || !input.trim()}>
            {busy === 'join' ? 'Entrando…' : 'Unirse'}
          </button>
        </form>

        {on_exit && (
          <button type="button" data-testid="lobby-exit" className="btn btn-danger w-full" onClick={on_exit}>
            Volver al juego
          </button>
        )}
      </div>
    </section>
  );
}
