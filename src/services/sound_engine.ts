/**
 * Efectos de sonido sintetizados con Web Audio API (sin archivos externos ni dependencias).
 * Todas las funciones son seguras: si el audio no está disponible o está bloqueado, no hacen nada.
 */

let audio_context: AudioContext | null = null;
let sound_enabled = true;

export function set_sound_enabled(enabled: boolean): void {
  sound_enabled = enabled;
}

export function is_sound_enabled(): boolean {
  return sound_enabled;
}

function get_context(): AudioContext | null {
  if (!sound_enabled || typeof window === 'undefined') return null;
  try {
    if (!audio_context) {
      const ctor: typeof AudioContext | undefined =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!ctor) return null;
      audio_context = new ctor();
    }
    if (audio_context.state === 'suspended') void audio_context.resume().catch(() => undefined);
    return audio_context;
  } catch {
    return null;
  }
}

function tone(ctx: AudioContext, opts: { freq: number; end_freq?: number; start?: number; duration: number; type?: OscillatorType; gain?: number }): void {
  const start = ctx.currentTime + (opts.start ?? 0);
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = opts.type ?? 'sine';
  osc.frequency.setValueAtTime(opts.freq, start);
  if (opts.end_freq) osc.frequency.exponentialRampToValueAtTime(opts.end_freq, start + opts.duration);
  const peak = opts.gain ?? 0.15;
  amp.gain.setValueAtTime(0.0001, start);
  amp.gain.exponentialRampToValueAtTime(peak, start + 0.01);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + opts.duration);
  osc.connect(amp).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + opts.duration + 0.05);
}

function noise(ctx: AudioContext, opts: { start?: number; duration: number; gain?: number; filter_freq: number; filter_end?: number }): void {
  const start = ctx.currentTime + (opts.start ?? 0);
  const frames = Math.floor(ctx.sampleRate * opts.duration);
  const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(opts.filter_freq, start);
  if (opts.filter_end) filter.frequency.exponentialRampToValueAtTime(opts.filter_end, start + opts.duration);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(opts.gain ?? 0.25, start);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + opts.duration);
  source.connect(filter).connect(amp).connect(ctx.destination);
  source.start(start);
}

export function play_radar_ping(): void {
  const ctx = get_context();
  if (!ctx) return;
  tone(ctx, { freq: 1400, end_freq: 900, duration: 0.35, gain: 0.08 });
}

export function play_missile_launch(): void {
  const ctx = get_context();
  if (!ctx) return;
  noise(ctx, { duration: 0.6, gain: 0.18, filter_freq: 3000, filter_end: 300 });
  tone(ctx, { freq: 220, end_freq: 900, duration: 0.55, type: 'sawtooth', gain: 0.05 });
}

export function play_hit(): void {
  const ctx = get_context();
  if (!ctx) return;
  noise(ctx, { start: 0.35, duration: 0.5, gain: 0.35, filter_freq: 1800, filter_end: 120 });
  tone(ctx, { freq: 110, end_freq: 40, start: 0.35, duration: 0.5, type: 'triangle', gain: 0.3 });
}

export function play_splash(): void {
  const ctx = get_context();
  if (!ctx) return;
  noise(ctx, { start: 0.35, duration: 0.45, gain: 0.14, filter_freq: 1200, filter_end: 400 });
}

export function play_sunk(): void {
  const ctx = get_context();
  if (!ctx) return;
  play_hit();
  tone(ctx, { freq: 440, end_freq: 80, start: 0.8, duration: 0.9, type: 'sawtooth', gain: 0.1 });
}

export function play_victory(): void {
  const ctx = get_context();
  if (!ctx) return;
  [523, 659, 784, 1047].forEach((freq, i) => tone(ctx, { freq, start: i * 0.18, duration: 0.3, type: 'square', gain: 0.07 }));
}

export function play_defeat(): void {
  const ctx = get_context();
  if (!ctx) return;
  [392, 330, 262, 196].forEach((freq, i) => tone(ctx, { freq, start: i * 0.25, duration: 0.4, type: 'sawtooth', gain: 0.07 }));
}

export function play_ui_click(): void {
  const ctx = get_context();
  if (!ctx) return;
  tone(ctx, { freq: 800, duration: 0.06, type: 'square', gain: 0.04 });
}
