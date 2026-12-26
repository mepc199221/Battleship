import { useEffect, useState, type FormEvent } from 'react';
import VoiceHelp from './VoiceHelp';
import type { voice_control } from '../hooks/use_voice_control';
import { get_preferred_voice, is_voice_reply_supported, list_latam_voices, preview_voice, set_preferred_voice } from '../services/radio_speech';

interface voice_controls_props {
  /** Ayuda con ejemplos de órdenes; null = no mostrarla (p. ej. el despliegue ya trae la suya). */
  help_context?: 'battle' | 'map' | null;
  voice: voice_control;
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
  const [hq_voices, set_hq_voices] = useState<SpeechSynthesisVoice[]>(() => list_latam_voices());
  const [voice_uri, set_voice_uri] = useState(() => get_preferred_voice() ?? '');

  useEffect(() => {
    if (!is_voice_reply_supported()) return;
    const refresh = () => set_hq_voices(list_latam_voices());
    refresh();
    window.speechSynthesis.addEventListener('voiceschanged', refresh);
    return () => window.speechSynthesis.removeEventListener('voiceschanged', refresh);
  }, []);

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

        {is_voice_reply_supported() && (
          <div className="flex items-center gap-1">
            <select
              data-testid="voice-hq-select"
              aria-label="Voz del cuartel general"
              value={voice_uri}
              onChange={(e) => {
                set_voice_uri(e.target.value);
                set_preferred_voice(e.target.value || null);
              }}
              className="max-w-[14rem] rounded border border-radar-600 bg-radar-900 px-2 py-1 text-xs text-radar-300"
            >
              <option value="">Voz automática (español Latinoamérica)</option>
              {hq_voices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} · {v.lang}
                </option>
              ))}
            </select>
            <button type="button" data-testid="voice-hq-preview" className="btn px-2 py-1 text-xs" onClick={preview_voice} title="Escuchar la voz elegida">
              Probar
            </button>
          </div>
        )}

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
