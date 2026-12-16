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

function pick_spanish_voice(): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  return voices.find((v) => v.lang.toLowerCase().startsWith('es-es')) ?? voices.find((v) => v.lang.toLowerCase().startsWith('es'));
}

export function speak_es(text: string): void {
  if (!replies_enabled) return;

  if (is_test_mode()) {
    (window.__battleship_spoken__ ??= []).push(text);
    return;
  }
  if (!is_voice_reply_supported()) return;

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'es-ES';
    utterance.rate = 1.05;
    utterance.pitch = 0.9;
    const voice = pick_spanish_voice();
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
