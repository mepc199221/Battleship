import { useState, type FormEvent } from 'react';
import VoiceHelp from './VoiceHelp';
import { voice_languages, type voice_control } from '../hooks/use_voice_control';

interface voice_controls_props {
  /** Ayuda con ejemplos de órdenes; null = no mostrarla (p. ej. el despliegue ya trae la suya). */
  help_context?: 'battle' | 'map' | null;
  voice: voice_control;
  lang: string;
  on_lang_change: (lang: string) => void;
  on_text_command: (text: string) => void;
  feedback: string;
  tts_enabled: boolean;
  on_toggle_tts: () => void;
  sound_enabled: boolean;
  on_toggle_sound: () => void;
  confirm_enabled: boolean;
  on_toggle_confirm: () => void;
}

export default function VoiceControls({
  voice,
  lang,
  on_lang_change,
  on_text_command,
  feedback,
  tts_enabled,
  on_toggle_tts,
  sound_enabled,
  on_toggle_sound,
  confirm_enabled,
  on_toggle_confirm,
  help_context = null,
}: voice_controls_props) {
  const [text, set_text] = useState('');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim()) return;
    on_text_command(text.trim());
    set_text('');
  };

  const status = !voice.supported ? 'Voz no disponible' : voice.listening ? 'Micrófono activo — escuchando' : 'Micrófono apagado';

  return (
    <section data-testid="voice-controls" className="panel p-3">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          data-testid="mic-button"
          aria-pressed={voice.listening}
          disabled={!voice.supported}
          onClick={voice.toggle}
          className={`btn flex items-center gap-2 ${voice.listening ? 'btn-danger' : ''}`}
        >
          <span aria-hidden className={`inline-block h-2.5 w-2.5 rounded-full ${voice.listening ? 'animate-blink bg-alert-500' : 'bg-radar-600'}`} />
          Radio / Micrófono {voice.listening ? 'activo' : 'apagado'}
        </button>

        <span data-testid="voice-status" data-listening={voice.listening ? 'true' : 'false'} className="text-xs uppercase tracking-wider text-radar-400">
          {status}
        </span>

        <select
          data-testid="voice-lang-select"
          aria-label="Idioma de reconocimiento"
          value={lang}
          onChange={(e) => on_lang_change(e.target.value)}
          className="rounded border border-radar-600 bg-radar-900 px-2 py-1 text-xs text-radar-300"
        >
          {voice_languages.map((l) => (
            <option key={l.code} value={l.code}>
              {l.label}
            </option>
          ))}
        </select>

        <div className="ml-auto flex gap-2 text-xs">
          <button type="button" data-testid="tts-toggle" aria-pressed={tts_enabled} className="btn px-2 py-1" onClick={on_toggle_tts}>
            Voz HQ: {tts_enabled ? 'ON' : 'OFF'}
          </button>
          <button type="button" data-testid="confirm-toggle" aria-pressed={confirm_enabled} className="btn px-2 py-1" onClick={on_toggle_confirm} title="Pedir confirmación antes de ejecutar una orden de voz">
            Confirmar voz: {confirm_enabled ? 'ON' : 'OFF'}
          </button>
          <button type="button" data-testid="sound-toggle" aria-pressed={sound_enabled} className="btn px-2 py-1" onClick={on_toggle_sound}>
            Sonido: {sound_enabled ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      {!voice.supported && (
        <p data-testid="voice-unsupported" className="mt-2 text-xs text-amber-400">
          Su navegador no soporta reconocimiento de voz (use Chrome o Edge). Puede dar las órdenes por clic o escribirlas aquí abajo.
        </p>
      )}
      {voice.error && (
        <p data-testid="voice-error" role="alert" className="mt-2 text-xs text-alert-400">
          {voice.error}
        </p>
      )}

      <div className="mt-2 grid gap-2 md:grid-cols-2">
        <div className="min-h-[2.5rem] rounded border border-radar-600/60 bg-radar-950/60 px-2 py-1 text-xs">
          <div className="text-radar-400">Última transmisión</div>
          <div data-testid="voice-transcript" className="text-radar-300">
            {voice.interim ? <i className="text-radar-400">{voice.interim}…</i> : feedback || '—'}
          </div>
        </div>

        <form onSubmit={submit} className="flex gap-2">
          <input
            data-testid="command-input"
            value={text}
            onChange={(e) => set_text(e.target.value)}
            placeholder='Orden escrita: "Fuego en B4", "Atacar Japón"'
            aria-label="Orden escrita"
            className="min-w-0 flex-1 rounded border border-radar-600 bg-radar-950 px-2 py-1 text-sm text-radar-300 placeholder:text-radar-600"
          />
          <button type="submit" data-testid="command-submit" className="btn">
            Enviar
          </button>
        </form>
      </div>
      {help_context && (
        <div className="mt-2">
          <VoiceHelp context={help_context} />
        </div>
      )}
    </section>
  );
}
