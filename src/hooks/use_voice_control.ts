import { useCallback, useEffect, useRef, useState } from 'react';
import { is_speaking } from '../services/radio_speech';

/* Tipos mínimos de la Web Speech API (no vienen en lib.dom de TypeScript). */
interface recognition_alternative {
  transcript: string;
  confidence: number;
}
interface recognition_result {
  isFinal: boolean;
  length: number;
  [index: number]: recognition_alternative;
}
interface recognition_event {
  resultIndex: number;
  results: { length: number; [index: number]: recognition_result };
}
interface recognition_error_event {
  error: string;
  message?: string;
}
interface recognition_like {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: recognition_event) => void) | null;
  onerror: ((event: recognition_error_event) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type recognition_constructor = new () => recognition_like;

function get_recognition_constructor(): recognition_constructor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: recognition_constructor; webkitSpeechRecognition?: recognition_constructor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const voice_languages = [
  { code: 'es-ES', label: 'Español (España)' },
  { code: 'es-MX', label: 'Español (México)' },
  { code: 'es-AR', label: 'Español (Argentina)' },
  { code: 'es-CO', label: 'Español (Colombia)' },
  { code: 'es-CL', label: 'Español (Chile)' },
  { code: 'es-PE', label: 'Español (Perú)' },
  { code: 'es-VE', label: 'Español (Venezuela)' },
  { code: 'es-US', label: 'Español (Estados Unidos)' },
  { code: 'es-419', label: 'Español (Latinoamérica)' },
] as const;

export interface use_voice_control_options {
  lang: string;
  /** Se invoca con cada frase final reconocida. */
  on_transcript: (transcript: string) => void;
}

export interface voice_control {
  supported: boolean;
  /** El micrófono está encendido (escucha continua). */
  listening: boolean;
  error: string | null;
  interim: string;
  last_transcript: string;
  start: () => void;
  stop: () => void;
  toggle: () => void;
}

const restart_delay_ms = 250;

export function use_voice_control({ lang, on_transcript }: use_voice_control_options): voice_control {
  const [supported] = useState(() => get_recognition_constructor() !== null);
  const [listening, set_listening] = useState(false);
  const [error, set_error] = useState<string | null>(null);
  const [interim, set_interim] = useState('');
  const [last_transcript, set_last_transcript] = useState('');

  const recognition_ref = useRef<recognition_like | null>(null);
  const wanted_ref = useRef(false);
  const restart_timer_ref = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const on_transcript_ref = useRef(on_transcript);
  const lang_ref = useRef(lang);
  on_transcript_ref.current = on_transcript;
  lang_ref.current = lang;

  const stop = useCallback(() => {
    wanted_ref.current = false;
    if (restart_timer_ref.current) clearTimeout(restart_timer_ref.current);
    set_listening(false);
    set_interim('');
    const recognition = recognition_ref.current;
    recognition_ref.current = null;
    if (recognition) {
      try {
        recognition.stop();
      } catch {
        // ya detenido
      }
    }
  }, []);

  const start = useCallback(() => {
    const ctor = get_recognition_constructor();
    if (!ctor) {
      set_error('Este navegador no soporta reconocimiento de voz. Use Chrome/Edge o escriba las órdenes.');
      return;
    }
    if (wanted_ref.current) return;

    set_error(null);
    let recognition: recognition_like;
    try {
      recognition = new ctor();
    } catch {
      set_error('No fue posible iniciar el reconocimiento de voz.');
      return;
    }
    recognition.lang = lang_ref.current;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      let interim_text = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result[0]?.transcript ?? '';
        if (!result.isFinal) {
          interim_text += text;
          continue;
        }
        // Ignorar lo captado mientras el HQ habla (evita responderse a sí mismo).
        if (is_speaking()) continue;
        const clean = text.trim();
        if (!clean) continue;
        set_last_transcript(clean);
        on_transcript_ref.current(clean);
      }
      set_interim(interim_text);
    };

    recognition.onerror = (event) => {
      switch (event.error) {
        case 'not-allowed':
        case 'service-not-allowed':
          set_error('Permiso de micrófono denegado. Habilítelo en el navegador o escriba las órdenes.');
          stop();
          break;
        case 'audio-capture':
          set_error('No se detectó ningún micrófono.');
          stop();
          break;
        case 'network':
          set_error('Error de red en el servicio de reconocimiento de voz.');
          stop();
          break;
        case 'no-speech':
        case 'aborted':
          break; // normales en escucha continua
        default:
          set_error(`Error de reconocimiento: ${event.error}`);
      }
    };

    recognition.onend = () => {
      // Chrome corta la escucha tras unos segundos de silencio: reiniciar mientras siga activo.
      if (!wanted_ref.current || recognition_ref.current !== recognition) return;
      restart_timer_ref.current = setTimeout(() => {
        if (!wanted_ref.current || recognition_ref.current !== recognition) return;
        try {
          recognition.lang = lang_ref.current;
          recognition.start();
        } catch {
          // ya iniciado
        }
      }, restart_delay_ms);
    };

    recognition_ref.current = recognition;
    wanted_ref.current = true;
    set_listening(true);
    try {
      recognition.start();
    } catch {
      set_error('No fue posible activar el micrófono.');
      stop();
    }
  }, [stop]);

  const toggle = useCallback(() => {
    if (wanted_ref.current) stop();
    else start();
  }, [start, stop]);

  useEffect(() => {
    if (recognition_ref.current) recognition_ref.current.lang = lang;
  }, [lang]);

  useEffect(() => stop, [stop]);

  return { supported, listening, error, interim, last_transcript, start, stop, toggle };
}
