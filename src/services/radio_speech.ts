import { is_test_mode } from './test_mode';

/**
 * Respuestas de radio del cuartel general con SpeechSynthesis.
 * En modo de prueba no se reproduce audio: el texto se acumula en `window.__battleship_spoken__`.
 */

let replies_enabled = true;
let speaking = false;
let speaking_timeout: ReturnType<typeof setTimeout> | undefined;

export function set_voice_replies_enabled(enabled: boolean): void {
  replies_enabled = enabled;
  if (!enabled) cancel_speech();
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
  if (is_voice_reply_supported()) window.speechSynthesis.cancel();
}

const VOICE_KEY = 'battleship.voz_hq';
/** Variantes latinoamericanas, de más a menos preferida. España (es-ES) se descarta a propósito. */
const LATAM_ORDER = ['es-419', 'es-mx', 'es-us', 'es-co', 'es-ar', 'es-cl', 'es-pe', 've', 'es-'];

export function is_latam_spanish(lang: string): boolean {
  const l = lang.toLowerCase().replace('_', '-');
  return l.startsWith('es') && !l.startsWith('es-es') && l !== 'es';
}

/** Voces de español latinoamericano disponibles en el dispositivo, ordenadas por preferencia y nombre. */
export function list_latam_voices(): SpeechSynthesisVoice[] {
  if (!is_voice_reply_supported()) return [];
  const rank = (v: SpeechSynthesisVoice) => {
    const l = v.lang.toLowerCase().replace('_', '-');
    const i = LATAM_ORDER.findIndex((p) => l.startsWith(p) || l.endsWith(p));
    return i === -1 ? LATAM_ORDER.length : i;
  };
  return window.speechSynthesis
    .getVoices()
    .filter((v) => is_latam_spanish(v.lang))
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

export function get_preferred_voice(): string | null {
  try {
    return window.localStorage.getItem(VOICE_KEY);
  } catch {
    return null;
  }
}

/** Guarda la voz elegida (voiceURI) o vuelve a la automática con null. */
export function set_preferred_voice(voice_uri: string | null): void {
  try {
    if (voice_uri) window.localStorage.setItem(VOICE_KEY, voice_uri);
    else window.localStorage.removeItem(VOICE_KEY);
  } catch {
    /* sin almacenamiento: se usa solo en esta sesión del navegador */
  }
}

function pick_spanish_voice(): SpeechSynthesisVoice | undefined {
  const voices = list_latam_voices();
  const wanted = get_preferred_voice();
  return voices.find((v) => v.voiceURI === wanted) ?? voices[0];
}

/** Dice una frase de ejemplo con la voz elegida, aunque las respuestas de radio estén apagadas. */
export function preview_voice(): void {
  speak_es('Cuartel general a la escucha. Esperando sus órdenes, general.', true);
}

export function speak_es(text: string, force = false): void {
  if (!replies_enabled && !force) return;

  if (is_test_mode()) {
    (window.__battleship_spoken__ ??= []).push(text);
    return;
  }
  if (!is_voice_reply_supported()) return;

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const voice = pick_spanish_voice();
    utterance.lang = voice?.lang ?? 'es-419';
    utterance.rate = 1.05;
    utterance.pitch = 0.9;
    if (voice) utterance.voice = voice;

    const finish = () => {
      speaking = false;
      if (speaking_timeout) clearTimeout(speaking_timeout);
    };
    utterance.onstart = () => {
      speaking = true;
    };
    utterance.onend = finish;
    utterance.onerror = finish;

    speaking = true;
    // Seguro anti-bloqueo: algunos navegadores nunca disparan onend.
    if (speaking_timeout) clearTimeout(speaking_timeout);
    speaking_timeout = setTimeout(finish, 2000 + text.length * 90);
    window.speechSynthesis.speak(utterance);
  } catch {
    speaking = false;
  }
}
