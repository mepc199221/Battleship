import { is_test_mode } from './test_mode';
import { elegir_voz, filtrar_voces } from './voces_narrador';

/**
 * Narración del cuartel general con SpeechSynthesis (modo narrativo, opt-in).
 * En modo de prueba no se reproduce audio: el texto se acumula en `window.__battleship_spoken__`
 * (salvo que la prueba active `window.__BATTLESHIP_REAL_SPEECH__` para ejercitar `speechSynthesis`).
 */

declare global {
  interface Window {
    /** Solo pruebas: en modo de prueba, además de registrar el texto, llama de verdad a `speechSynthesis` (mock). */
    __BATTLESHIP_REAL_SPEECH__?: boolean;
  }
}

const VOICE_KEY = 'battleship.voz_hq';
const NARRATIVE_KEY = 'battleship.modo_narrativo';
const MUTED_KEY = 'battleship.narracion_muda';
/** Si la voz no dispara `start` en este tiempo, se considera que no funciona. */
const START_TIMEOUT_MS = 1500;

function read_flag(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write_flag(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    /* sin almacenamiento: vale para esta sesión */
  }
}

/** Opt-in: apagado por defecto y recordado; en modo de prueba arranca encendido (las pruebas leen el texto narrado). */
function initial_narrative(): boolean {
  if (typeof window === 'undefined') return false;
  const saved = read_flag(NARRATIVE_KEY);
  if (saved === 'on') return true;
  if (saved === 'off') return false;
  return is_test_mode();
}

let replies_enabled = initial_narrative();
let narration_muted = typeof window !== 'undefined' && read_flag(MUTED_KEY) === '1';
let speaking = false;
let speaking_timeout: ReturnType<typeof setTimeout> | undefined;
let start_watchdog: ReturnType<typeof setTimeout> | undefined;
const broken_voices = new Set<string>();
const voice_listeners = new Set<() => void>();

export function is_narrative_enabled(): boolean {
  return replies_enabled;
}

export function set_voice_replies_enabled(enabled: boolean): void {
  replies_enabled = enabled;
  write_flag(NARRATIVE_KEY, enabled ? 'on' : 'off');
  if (!enabled) cancel_speech();
}

export function is_narration_muted(): boolean {
  return narration_muted;
}

/** Silencia solo la voz del narrador y corta al instante la frase que esté sonando. */
export function set_narration_muted(muted: boolean): void {
  narration_muted = muted;
  write_flag(MUTED_KEY, muted ? '1' : null);
  if (muted) cancel_speech();
}

export function is_voice_reply_supported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
}

/** Verdadero mientras el HQ habla: el reconocimiento ignora lo que escuche para no oír su propia voz. */
export function is_speaking(): boolean {
  return speaking;
}

export function cancel_speech(): void {
  speaking = false;
  if (speaking_timeout) clearTimeout(speaking_timeout);
  if (start_watchdog) clearTimeout(start_watchdog);
  if (is_voice_reply_supported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      /* motor de voz caído: nada que cancelar */
    }
  }
}

/** Voces en español realmente disponibles y no descartadas en esta sesión, de la mejor a la peor. */
export function list_spanish_voices(): SpeechSynthesisVoice[] {
  if (!is_voice_reply_supported()) return [];
  try {
    return filtrar_voces(window.speechSynthesis.getVoices(), broken_voices);
  } catch {
    return [];
  }
}

/** Avisa cuando cambia la lista (el navegador carga voces o una voz se descarta). Devuelve la función para dejar de escuchar. */
export function on_voices_change(cb: () => void): () => void {
  voice_listeners.add(cb);
  let native: (() => void) | undefined;
  if (is_voice_reply_supported()) {
    native = () => cb();
    window.speechSynthesis.addEventListener?.('voiceschanged', native);
  }
  return () => {
    voice_listeners.delete(cb);
    if (native) window.speechSynthesis.removeEventListener?.('voiceschanged', native);
  };
}

function mark_voice_broken(voice_uri: string): void {
  if (broken_voices.has(voice_uri)) return;
  broken_voices.add(voice_uri);
  // Si era la elegida, se vuelve a la automática.
  if (get_preferred_voice() === voice_uri) set_preferred_voice(null);
  voice_listeners.forEach((cb) => cb());
}

export function get_preferred_voice(): string | null {
  return read_flag(VOICE_KEY);
}

/** Guarda la voz elegida (voiceURI) o vuelve a la automática con null. */
export function set_preferred_voice(voice_uri: string | null): void {
  write_flag(VOICE_KEY, voice_uri);
}

function pick_spanish_voice(): SpeechSynthesisVoice | undefined {
  if (!is_voice_reply_supported()) return undefined;
  try {
    return elegir_voz(window.speechSynthesis.getVoices(), get_preferred_voice(), broken_voices);
  } catch {
    return undefined;
  }
}

/** Dice una frase de ejemplo con la voz elegida, aunque el modo narrativo esté apagado. */
export function preview_voice(): void {
  speak_es('Cuartel general a la escucha. Esperando sus órdenes, general.', true);
}

export function speak_es(text: string, force = false, attempt = 0): void {
  if (narration_muted) return;
  if (!replies_enabled && !force) return;

  if (is_test_mode()) {
    if (attempt === 0) (window.__battleship_spoken__ ??= []).push(text);
    if (!window.__BATTLESHIP_REAL_SPEECH__) return;
  }
  if (!is_voice_reply_supported()) return;

  const voice = pick_spanish_voice();
  // Sin ninguna voz en español no se narra: leerlo con una voz de otro idioma sería ininteligible.
  if (!voice) return;

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = voice.lang;
    utterance.rate = 1.05;
    utterance.pitch = 0.9;
    utterance.voice = voice;

    let started = false;
    let failed = false;
    const finish = () => {
      speaking = false;
      if (speaking_timeout) clearTimeout(speaking_timeout);
      if (start_watchdog) clearTimeout(start_watchdog);
    };
    // La voz no funciona: se descarta y se reintenta con la siguiente, como máximo dos veces.
    const voice_failed = () => {
      if (failed || started) return;
      failed = true;
      finish();
      mark_voice_broken(voice.voiceURI);
      if (attempt < 2 && !narration_muted) speak_es(text, force, attempt + 1);
    };
    utterance.onstart = () => {
      started = true;
      speaking = true;
      if (start_watchdog) clearTimeout(start_watchdog);
    };
    utterance.onend = finish;
    utterance.onerror = (event) => {
      const reason = (event as SpeechSynthesisErrorEvent).error;
      // Cancelaciones y bloqueos por falta de gesto del usuario no significan que la voz esté rota.
      if (reason === 'canceled' || reason === 'interrupted' || reason === 'not-allowed') finish();
      else voice_failed();
    };

    speaking = true;
    // Seguro anti-bloqueo: algunos navegadores nunca disparan onend.
    if (speaking_timeout) clearTimeout(speaking_timeout);
    speaking_timeout = setTimeout(finish, 2000 + text.length * 90);
    if (start_watchdog) clearTimeout(start_watchdog);
    start_watchdog = setTimeout(() => {
      const sin_gesto = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive === false;
      if (!started && !sin_gesto) voice_failed();
    }, START_TIMEOUT_MS);
    window.speechSynthesis.speak(utterance);
  } catch {
    speaking = false;
  }
}
