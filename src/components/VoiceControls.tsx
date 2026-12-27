import { useEffect, useState, type FormEvent } from 'react';
import VoiceHelp from './VoiceHelp';
import type { voice_control } from '../hooks/use_voice_control';
import { music_is_muted, music_on_mute_change, music_set_muted } from '../services/music_engine';
import {
  get_preferred_voice,
  is_narration_muted,
  is_voice_reply_supported,
  list_spanish_voices,
  on_voices_change,
  preview_voice,
  set_narration_muted,
  set_preferred_voice,
} from '../services/radio_speech';

/** Tiempo que se espera a que el navegador cargue sus voces antes de dar el modo narrativo por no disponible. */
const VOICES_WAIT_MS = 1500;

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
  const [hq_voices, set_hq_voices] = useState<SpeechSynthesisVoice[]>(() => list_spanish_voices());
  const [voice_uri, set_voice_uri] = useState(() => get_preferred_voice() ?? '');
  const [voices_ready, set_voices_ready] = useState(() => !is_voice_reply_supported() || list_spanish_voices().length > 0);
  const [narration_muted, set_narration_muted_state] = useState(is_narration_muted);
  const [music_muted, set_music_muted_state] = useState(music_is_muted);

  useEffect(() => {
    if (!is_voice_reply_supported()) return;
    const refresh = () => {
      const voices = list_spanish_voices();
      set_hq_voices(voices);
      if (voices.length > 0) set_voices_ready(true);
      // La voz elegida ya no existe o se descartó: se vuelve a la automática.
      set_voice_uri((uri) => (uri && !voices.some((v) => v.voiceURI === uri) ? '' : uri));
    };
    refresh();
    const timer = setTimeout(() => set_voices_ready(true), VOICES_WAIT_MS);
    const stop = on_voices_change(refresh);
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, []);

  useEffect(() => music_on_mute_change(set_music_muted_state), []);

  const narrative_available = is_voice_reply_supported() && hq_voices.length > 0;
  const narrative_unavailable = voices_ready && !narrative_available;
  const toggle_narration_mute = () => {
    const next = !narration_muted;
    set_narration_muted(next);
    set_narration_muted_state(next);
  };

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

        {tts_enabled && narrative_available && (
          <div className="flex items-center gap-1">
            <select
              data-testid="voice-hq-select"
              aria-label="Voz del narrador"
              value={voice_uri}
              onChange={(e) => {
                set_voice_uri(e.target.value);
                set_preferred_voice(e.target.value || null);
              }}
              className="max-w-[14rem] rounded border border-radar-600 bg-radar-900 px-2 py-1 text-xs text-radar-300"
            >
              <option value="">Voz automática (español, mejor calidad)</option>
              {hq_voices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} · {v.lang}
                </option>
              ))}
            </select>
            <button
              type="button"
              data-testid="voice-hq-preview"
              className="btn px-2 py-1 text-xs"
              onClick={preview_voice}
              disabled={narration_muted}
              title={narration_muted ? 'Reactive la narración para probar la voz' : 'Escuchar la voz elegida'}
            >
              Probar
            </button>
          </div>
        )}

        <div className="flex flex-wrap gap-2 text-xs sm:ml-auto">
          <button
            type="button"
            data-testid="tts-toggle"
            aria-pressed={tts_enabled && !narrative_unavailable}
            disabled={narrative_unavailable}
            className="btn px-2 py-1"
            onClick={on_toggle_tts}
            title="El narrador del cuartel general lee las respuestas en voz alta"
          >
            Modo narrativo: {narrative_unavailable ? 'no disponible' : tts_enabled ? 'ON' : 'OFF'}
          </button>
          {tts_enabled && narrative_available && (
            <button
              type="button"
              data-testid="narrative-mute"
              aria-pressed={narration_muted}
              className={`btn px-2 py-1 ${narration_muted ? 'btn-danger' : ''}`}
              onClick={toggle_narration_mute}
              title="Silencia solo la voz del narrador; la música y los efectos siguen"
            >
              <span aria-hidden>🔇 </span>Narración: {narration_muted ? 'silenciada' : 'activa'}
            </button>
          )}
          <button type="button" data-testid="confirm-toggle" aria-pressed={confirm_enabled} className="btn px-2 py-1" onClick={on_toggle_confirm} title="Pedir confirmación antes de ejecutar una orden de voz">
            Confirmar voz: {confirm_enabled ? 'ON' : 'OFF'}
          </button>
          <button type="button" data-testid="sound-toggle" aria-pressed={sound_enabled} className="btn px-2 py-1" onClick={on_toggle_sound}>
            Sonido: {sound_enabled ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            data-testid="music-mute"
            aria-pressed={music_muted}
            className={`btn px-2 py-1 ${music_muted ? 'btn-danger' : ''}`}
            onClick={() => music_set_muted(!music_muted)}
            title="Silencia solo la música de fondo; los efectos siguen según «Sonido»"
          >
            <span aria-hidden>🎵 </span>Música: {music_muted ? 'silenciada' : 'activa'}
          </button>
        </div>
      </div>

      {narrative_unavailable && (
        <p data-testid="narrative-unavailable" role="status" className="mt-2 text-xs text-amber-400">
          Su dispositivo no tiene voces en español: el modo narrativo no está disponible.
        </p>
      )}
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
