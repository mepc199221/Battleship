import { country_catalog } from '../data/country_catalog';
import type { country_info, fleet_level } from '../data/country_types';
import { normalize_text, slugify } from './text_normalizer';

export type { country_info, fleet_level };

export const level_labels: Record<fleet_level, string> = {
  1: 'Recluta',
  2: 'Veterano',
  3: 'Élite',
};

export const level_descriptions: Record<fleet_level, string> = {
  1: 'Búsqueda aleatoria. Persigue los impactos pero comete errores.',
  2: 'Búsqueda en patrón de ajedrez. Ataque metódico.',
  3: 'Cálculo de probabilidades. Casi no desperdicia disparos.',
};

const excluded = new Set(['Antarctica']);

export const attackable_countries: country_info[] = country_catalog.filter((c) => !excluded.has(c.name_en));

export function find_country_by_name_en(name_en: string): country_info | undefined {
  return attackable_countries.find((c) => c.name_en === name_en);
}

export function country_test_id(name_en: string): string {
  return `country-${slugify(name_en)}`;
}

const phrase_index: Array<{ phrase: string; country: country_info }> = attackable_countries
  .flatMap((country) => {
    const phrases = new Set([country.name_es, country.name_en, ...country.aliases].map(normalize_text).filter(Boolean));
    return [...phrases].map((phrase) => ({ phrase, country }));
  })
  .sort((a, b) => b.phrase.length - a.phrase.length);

/** Busca un país (por nombre o alias) dentro de un texto ya normalizado. Gana la coincidencia más larga. */
export function find_country_in_text(normalized_text: string): country_info | null {
  const padded = ` ${normalized_text} `;
  for (const { phrase, country } of phrase_index) {
    if (padded.includes(` ${phrase} `)) return country;
  }
  return null;
}
