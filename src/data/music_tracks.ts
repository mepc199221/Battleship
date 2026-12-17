/**
 * Banda sonora de la batalla (máximo 3 pistas seleccionables).
 *
 * Las pistas por defecto son composiciones originales generadas con Web Audio: no usan
 * grabaciones de terceros. Para usar tus propios MP3 con licencia, copia los archivos a
 * `public/music/` y sustituye una entrada por `{ kind: 'file', id, title, style, src: '/music/mi_cancion.mp3' }`.
 *
 * Los patrones son de 16 pasos (semicorcheas = 1 compás de 4/4); `x` = golpe, `.` = silencio.
 */
export interface synth_track {
  kind: 'synth';
  id: string;
  title: string;
  style: string;
  bpm: number;
  /** Nota MIDI de la tónica (40 = Mi2). */
  root: number;
  /** Desplazamiento en semitonos de la tónica en cada compás (la progresión se repite). */
  progression: number[];
  kick: string;
  snare: string;
  hat: string;
  /** Platillo en el primer paso de cada 4 compases. */
  crash: boolean;
  bass: string;
  bass_wave: OscillatorType;
  /** Duración de cada nota del bajo, en pasos. */
  bass_len: number;
  bass_cutoff: number;
  chords: string;
  chord_kind: 'power' | 'minor' | 'pad';
  /** Duración de cada acorde, en pasos. */
  chord_len: number;
  chord_wave: OscillatorType;
  chord_cutoff: number;
  /** 0 = limpio; valores altos saturan la guitarra. */
  distortion: number;
  chord_gain: number;
  /** Melodía: dígito = índice en `arp_notes`, `.` = silencio. */
  arp?: string;
  arp_notes?: number[];
  arp_wave?: OscillatorType;
  arp_gain?: number;
}

export interface file_track {
  kind: 'file';
  id: string;
  title: string;
  style: string;
  src: string;
}

export type music_track = synth_track | file_track;

export const max_music_tracks = 3;

const all_tracks: music_track[] = [
  {
    kind: 'synth',
    id: 'trueno',
    title: 'Trueno de Acero',
    style: 'Hard rock',
    bpm: 124,
    root: 40,
    progression: [0, 0, 5, 7],
    kick: 'x.......x.x.....',
    snare: '....x.......x...',
    hat: 'x.x.x.x.x.x.x.x.',
    crash: true,
    bass: 'x.x.x.x.x.x.x.x.',
    bass_wave: 'sawtooth',
    bass_len: 2,
    bass_cutoff: 700,
    chords: 'x..x..x.x..x..x.',
    chord_kind: 'power',
    chord_len: 2,
    chord_wave: 'sawtooth',
    chord_cutoff: 3200,
    distortion: 60,
    chord_gain: 0.16,
  },
  {
    kind: 'synth',
    id: 'marcha',
    title: 'Marcha de Guerra',
    style: 'Épico militar',
    bpm: 100,
    root: 45,
    progression: [0, 0, -4, -2],
    kick: 'x...x...x...x...',
    snare: 'x.x.xxx.x.x.xxx.',
    hat: '................',
    crash: true,
    bass: 'x.......x.......',
    bass_wave: 'triangle',
    bass_len: 7,
    bass_cutoff: 600,
    chords: 'x.......x.x.....',
    chord_kind: 'minor',
    chord_len: 3,
    chord_wave: 'sawtooth',
    chord_cutoff: 1800,
    distortion: 0,
    chord_gain: 0.14,
    arp: '0.....2.....3.1.',
    arp_notes: [0, 3, 7, 12],
    arp_wave: 'square',
    arp_gain: 0.07,
  },
  {
    kind: 'synth',
    id: 'radar',
    title: 'Radar Nocturno',
    style: 'Synthwave',
    bpm: 112,
    root: 38,
    progression: [0, -2, -4, -5],
    kick: 'x...x...x...x...',
    snare: '....x.......x...',
    hat: 'x.x.x.x.x.x.x.x.',
    crash: false,
    bass: 'xxxxxxxxxxxxxxxx',
    bass_wave: 'sawtooth',
    bass_len: 1,
    bass_cutoff: 420,
    chords: 'x...............',
    chord_kind: 'pad',
    chord_len: 15,
    chord_wave: 'sawtooth',
    chord_cutoff: 1400,
    distortion: 0,
    chord_gain: 0.07,
    arp: '0123210301232103',
    arp_notes: [0, 7, 12, 15],
    arp_wave: 'sawtooth',
    arp_gain: 0.06,
  },
];

export const music_tracks: music_track[] = all_tracks.slice(0, max_music_tracks);
