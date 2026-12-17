import { expect, test } from '@playwright/test';
import { country_catalog } from '../../src/data/country_catalog';
import { general_profile, hash_text, rank_titles } from '../../src/services/general_avatar';

test.describe('generales por país', () => {
  test('el mismo país siempre tiene el mismo general', () => {
    expect(general_profile('Brazil', 2)).toEqual(general_profile('Brazil', 2));
    expect(general_profile(' brazil ', 2)).toEqual(general_profile('Brazil', 2));
    expect(hash_text('Japan')).toBe(hash_text('Japan'));
  });

  test('las estrellas y el cargo siguen el nivel de la flota', () => {
    for (const level of [1, 2, 3] as const) {
      const p = general_profile('Chile', level);
      expect(p.stars).toBe(level);
      expect(p.rank_title).toBe(rank_titles[level]);
    }
  });

  test('hay variedad: los países no comparten todos el mismo aspecto', () => {
    const firmas = new Set(country_catalog.map((c) => {
      const p = general_profile(c.name_en, c.level);
      return [p.skin, p.hair, p.hat, p.facial_hair, p.eyewear, p.uniform_hue, p.medals].join('|');
    }));
    expect(firmas.size).toBeGreaterThan(country_catalog.length * 0.8);
    const gorras = new Set(country_catalog.map((c) => general_profile(c.name_en, c.level).hat));
    expect(gorras.size).toBe(5);
  });
});
