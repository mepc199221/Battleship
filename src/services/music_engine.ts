import type { music_track, synth_track } from '../data/music_tracks';
import { ensure_audio_context } from './sound_engine';

/**
 * Motor de la banda sonora: secuenciador con Web Audio (lookahead) que toca una pista a la vez.
 * Las pistas `file` se reproducen con un <audio> en bucle.
 */

// Con la pestaña en segundo plano los temporizadores se limitan a ~1 s: la ventana lo cubre.
const lookahead_s = 1.1;
const tick_ms = 40;

let volume = 0.35;
const muted_key = 'battleship.musica_muda';
let muted = read_muted();
const mute_listeners = new Set<(muted: boolean) => void>();

function read_muted(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(muted_key) === '1';
  } catch {
    return false;
  }
}

const effective_volume = (): number => (muted ? 0 : volume);

/** Silencia solo la música de fondo (los efectos de sonido siguen su propio interruptor). Se recuerda en el navegador. */
export function music_set_muted(next: boolean): void {
  muted = next;
  try {
    if (next) window.localStorage.setItem(muted_key, '1');
    else window.localStorage.removeItem(muted_key);
  } catch {
    /* sin almacenamiento: vale para esta sesión */
  }
  if (bus) bus.gain.setTargetAtTime(effective_volume(), bus.context.currentTime, 0.03);
  if (audio_element) audio_element.volume = effective_volume();
  mute_listeners.forEach((cb) => cb(muted));
}

export function music_is_muted(): boolean {
  return muted;
}

export function music_on_mute_change(cb: (muted: boolean) => void): () => void {
  mute_listeners.add(cb);
  return () => mute_listeners.delete(cb);
}
let timer: ReturnType<typeof setInterval> | undefined;
let bus: GainNode | null = null;
let audio_element: HTMLAudioElement | null = null;
let playing = false;
let noise_cache: { ctx: AudioContext; buffer: AudioBuffer } | null = null;

const midi_to_hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

function noise_buffer(ctx: AudioContext): AudioBuffer {
  if (noise_cache?.ctx === ctx) return noise_cache.buffer;
  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  noise_cache = { ctx, buffer };
  return buffer;
}

function distortion_curve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 2048;
  const curve = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

/* ── Percusión ── */

function kick(ctx: AudioContext, out: AudioNode, when: number): void {
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.frequency.setValueAtTime(150, when);
  osc.frequency.exponentialRampToValueAtTime(45, when + 0.12);
  amp.gain.setValueAtTime(0.9, when);
  amp.gain.exponentialRampToValueAtTime(0.001, when + 0.28);
  osc.connect(amp).connect(out);
  osc.start(when);
  osc.stop(when + 0.3);
}

function noise_hit(ctx: AudioContext, out: AudioNode, when: number, opts: { duration: number; gain: number; type: BiquadFilterType; freq: number }): void {
  const source = ctx.createBufferSource();
  source.buffer = noise_buffer(ctx);
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = opts.type;
  filter.frequency.value = opts.freq;
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(opts.gain, when);
  amp.gain.exponentialRampToValueAtTime(0.001, when + opts.duration);
  source.connect(filter).connect(amp).connect(out);
  source.start(when, Math.random() * 0.5);
  source.stop(when + opts.duration + 0.02);
}

function snare(ctx: AudioContext, out: AudioNode, when: number): void {
  noise_hit(ctx, out, when, { duration: 0.16, gain: 0.45, type: 'bandpass', freq: 1800 });
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(190, when);
  amp.gain.setValueAtTime(0.25, when);
  amp.gain.exponentialRampToValueAtTime(0.001, when + 0.1);
  osc.connect(amp).connect(out);
  osc.start(when);
  osc.stop(when + 0.12);
}

/* ── Instrumentos melódicos ── */

function tone(ctx: AudioContext, out: AudioNode, when: number, opts: { midi: number; duration: number; gain: number; wave: OscillatorType; cutoff: number }): void {
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const amp = ctx.createGain();
  osc.type = opts.wave;
  osc.frequency.value = midi_to_hz(opts.midi);
  filter.type = 'lowpass';
  filter.frequency.value = opts.cutoff;
  amp.gain.setValueAtTime(0.0001, when);
  amp.gain.linearRampToValueAtTime(opts.gain, when + 0.01);
  amp.gain.exponentialRampToValueAtTime(0.0001, when + opts.duration);
  osc.connect(filter).connect(amp).connect(out);
  osc.start(when);
  osc.stop(when + opts.duration + 0.05);
}

function chord(ctx: AudioContext, out: AudioNode, when: number, opts: { midis: number[]; duration: number; gain: number; wave: OscillatorType; cutoff: number; distortion: number }): void {
  const filter = ctx.createBiquadFilter();
  const amp = ctx.createGain();
  filter.type = 'lowpass';
  filter.frequency.value = opts.cutoff;
  amp.gain.setValueAtTime(0.0001, when);
  amp.gain.linearRampToValueAtTime(opts.gain, when + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, when + opts.duration);

  let input: AudioNode = filter;
  if (opts.distortion > 0) {
    const shaper = ctx.createWaveShaper();
    shaper.curve = distortion_curve(opts.distortion);
    shaper.oversample = '2x';
    shaper.connect(filter);
    input = shaper;
  }
  filter.connect(amp).connect(out);

  for (const midi of opts.midis) {
    const osc = ctx.createOscillator();
    osc.type = opts.wave;
    osc.frequency.value = midi_to_hz(midi);
    osc.detune.value = (Math.random() - 0.5) * 12;
    osc.connect(input);
    osc.start(when);
    osc.stop(when + opts.duration + 0.05);
  }
}

const chord_shapes: Record<synth_track['chord_kind'], number[]> = {
  power: [12, 19, 24],
  minor: [12, 15, 19],
  pad: [12, 15, 19, 24],
};

function schedule_step(ctx: AudioContext, out: AudioNode, track: synth_track, index: number, when: number): void {
  const sixteenth = 60 / track.bpm / 4;
  const step = index % 16;
  const bar = Math.floor(index / 16);
  const root = track.root + track.progression[bar % track.progression.length];
  const hit = (pattern: string | undefined): boolean => pattern?.[step] === 'x';

  if (hit(track.kick)) kick(ctx, out, when);
  if (hit(track.snare)) snare(ctx, out, when);
  if (hit(track.hat)) noise_hit(ctx, out, when, { duration: 0.04, gain: 0.06, type: 'highpass', freq: 7000 });
  if (track.crash && step === 0 && bar % 4 === 0) noise_hit(ctx, out, when, { duration: 1.1, gain: 0.12, type: 'highpass', freq: 4500 });

  if (hit(track.bass)) {
    tone(ctx, out, when, { midi: root, duration: track.bass_len * sixteenth, gain: 0.32, wave: track.bass_wave, cutoff: track.bass_cutoff });
  }
  if (hit(track.chords)) {
    chord(ctx, out, when, {
      midis: chord_shapes[track.chord_kind].map((interval) => root + interval),
      duration: track.chord_len * sixteenth,
      gain: track.chord_gain,
      wave: track.chord_wave,
      cutoff: track.chord_cutoff,
      distortion: track.distortion,
    });
  }

  const arp_symbol = track.arp?.[step];
  if (arp_symbol && arp_symbol !== '.' && track.arp_notes) {
    const interval = track.arp_notes[Number(arp_symbol)];
    if (interval !== undefined) {
      tone(ctx, out, when, { midi: root + 24 + interval, duration: sixteenth * 1.6, gain: track.arp_gain ?? 0.07, wave: track.arp_wave ?? 'square', cutoff: 3500 });
    }
  }
}

function play_synth(track: synth_track): void {
  const ctx = ensure_audio_context();
  if (!ctx) return;

  const out = ctx.createGain();
  out.gain.value = effective_volume();
  const compressor = ctx.createDynamicsCompressor();
  out.connect(compressor).connect(ctx.destination);
  bus = out;

  const sixteenth = 60 / track.bpm / 4;
  let next_time = ctx.currentTime + 0.08;
  let index = 0;
  const pump = () => {
    while (next_time < ctx.currentTime + lookahead_s) {
      schedule_step(ctx, out, track, index, next_time);
      next_time += sixteenth;
      index++;
    }
  };
  pump();
  timer = setInterval(pump, tick_ms);
  playing = true;
}

/* ── API pública ── */

export function music_play(track: music_track): void {
  music_stop();
  if (track.kind === 'file') {
    try {
      audio_element = new Audio(track.src);
      audio_element.loop = true;
      audio_element.volume = effective_volume();
      void audio_element.play().catch(() => undefined);
      playing = true;
    } catch {
      audio_element = null;
    }
    return;
  }
  try {
    play_synth(track);
  } catch {
    music_stop();
  }
}

export function music_stop(): void {
  if (timer) clearInterval(timer);
  timer = undefined;
  if (bus) {
    const old_bus = bus;
    const ctx = old_bus.context;
    old_bus.gain.cancelScheduledValues(ctx.currentTime);
    old_bus.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
    setTimeout(() => old_bus.disconnect(), 700);
    bus = null;
  }
  if (audio_element) {
    audio_element.pause();
    audio_element = null;
  }
  playing = false;
}

export function music_set_volume(next: number): void {
  volume = Math.min(1, Math.max(0, next));
  if (bus) bus.gain.setTargetAtTime(effective_volume(), bus.context.currentTime, 0.03);
  if (audio_element) audio_element.volume = effective_volume();
}

export function music_is_playing(): boolean {
  return playing;
}
