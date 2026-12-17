import { create_rng } from '../engine/rng';

/**
 * Generales militares de cada país: un aspecto determinista a partir del nombre.
 * No representan a personas reales ni a ninguna nacionalidad: la combinación se reparte al azar
 * (pero siempre igual para el mismo país) entre gorras, boinas, cascos, barbas, gafas y uniformes.
 */
export type general_hat = 'kepi' | 'beret' | 'helmet' | 'bicorn' | 'none';
export type general_facial_hair = 'none' | 'mustache' | 'beard' | 'goatee' | 'sideburns';
export type general_eyewear = 'none' | 'shades' | 'monocle';

export interface general_profile {
  skin: string;
  hair: string;
  hat: general_hat;
  facial_hair: general_facial_hair;
  eyewear: general_eyewear;
  /** Tono del uniforme (0-360). */
  uniform_hue: number;
  /** Condecoraciones en el pecho (0-3). */
  medals: number;
  /** Estrellas de general: coinciden con el nivel de la flota (1-3). */
  stars: 1 | 2 | 3;
  rank_title: string;
}

export const skin_tones = ['#f3d2b3', '#e0ac82', '#c68642', '#a0693f', '#7a4a2b', '#4f3020'] as const;
export const hair_colors = ['#2b211c', '#5a3a22', '#8d8d8d', '#d6d6d6', '#171717'] as const;
export const uniform_hues = [92, 104, 206, 216, 34, 152, 352] as const;
export const hats: readonly general_hat[] = ['kepi', 'beret', 'helmet', 'bicorn', 'none'];
export const facial_hairs: readonly general_facial_hair[] = ['none', 'mustache', 'beard', 'goatee', 'sideburns'];
export const eyewears: readonly general_eyewear[] = ['none', 'none', 'shades', 'monocle'];

export const rank_titles: Record<1 | 2 | 3, string> = {
  1: 'General de brigada',
  2: 'General de división',
  3: 'General de ejército',
};

/** FNV-1a de 32 bits: semilla estable a partir del texto. */
export function hash_text(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Aspecto del general de un país (o de un jugador): siempre el mismo para el mismo nombre. */
export function general_profile(name: string, level: 1 | 2 | 3): general_profile {
  const rng = create_rng(hash_text(name.trim().toLowerCase()));
  const pick = <T>(items: readonly T[]): T => items[rng.next_int(items.length)];
  return {
    skin: pick(skin_tones),
    hair: pick(hair_colors),
    hat: pick(hats),
    facial_hair: pick(facial_hairs),
    eyewear: pick(eyewears),
    uniform_hue: pick(uniform_hues),
    medals: rng.next_int(4),
    stars: level,
    rank_title: rank_titles[level],
  };
}
