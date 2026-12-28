import { expect, test } from '@playwright/test';
import {
  aperturas_por_conquista, esta_desbloqueado, estrellas_totales, orden_campana, paises_desbloqueados, paises_iniciales,
  puntos_totales, siguiente_a_desbloquear,
} from '../../src/engine/historia/campana';
import { attackable_countries } from '../../src/services/countries';

const orden = orden_campana();

test.describe('historia · campaña', () => {
  test('el orden son los atacables por nivel y luego por nombre en español, sin duplicados', () => {
    expect(new Set(orden).size).toBe(orden.length);
    expect([...orden].sort()).toEqual(attackable_countries.map((c) => c.name_en).sort());
    expect(orden).not.toContain('Antarctica');
    const info = new Map(attackable_countries.map((c) => [c.name_en, c]));
    for (let i = 1; i < orden.length; i++) {
      const a = info.get(orden[i - 1])!;
      const b = info.get(orden[i])!;
      expect(a.level < b.level || (a.level === b.level && a.name_es.localeCompare(b.name_es, 'es') <= 0)).toBe(true);
    }
    expect(orden_campana()).toEqual(orden);
    orden_campana().pop(); // es una copia
    expect(orden_campana()).toHaveLength(orden.length);
  });

  test('caso inicial: 3 países abiertos y los 2 siguientes se anuncian', () => {
    expect(paises_desbloqueados([])).toEqual(orden.slice(0, paises_iniciales));
    expect(siguiente_a_desbloquear([])).toEqual(orden.slice(3, 5));
    expect(esta_desbloqueado(orden[0], [])).toBe(true);
    expect(esta_desbloqueado(orden[3], [])).toBe(false);
  });

  test('cada conquista abre 2 más (1, 2 y 10 conquistas)', () => {
    for (const n of [1, 2, 10]) {
      const hechos = orden.slice(0, n);
      expect(paises_desbloqueados(hechos)).toEqual(orden.slice(0, paises_iniciales + aperturas_por_conquista * n));
    }
    expect(siguiente_a_desbloquear(orden.slice(0, 1))).toEqual(orden.slice(5, 7));
  });

  test('un conquistado fuera de orden sigue abierto y cuenta para abrir', () => {
    const lejano = orden[40];
    const r = paises_desbloqueados([lejano]);
    expect(r).toContain(lejano);
    expect(r).toEqual(orden.filter((c) => orden.indexOf(c) < 5 || c === lejano));
    expect(r).toHaveLength(6);
    expect(siguiente_a_desbloquear([lejano])).toEqual(orden.slice(5, 7));
  });

  test('duplicados y países desconocidos se ignoran', () => {
    expect(paises_desbloqueados([orden[0], orden[0], 'Atlantida', 'Antarctica'])).toEqual(paises_desbloqueados([orden[0]]));
    expect(paises_desbloqueados(['Atlantida'])).toEqual(paises_desbloqueados([]));
  });

  test('tope al final de la lista: todo abierto y nada que anunciar', () => {
    expect(paises_desbloqueados(orden)).toEqual(orden);
    expect(paises_desbloqueados(orden.slice(0, Math.ceil(orden.length / 2)))).toEqual(orden);
    expect(siguiente_a_desbloquear(orden)).toEqual([]);
    const casi = orden.slice(0, Math.floor((orden.length - 4) / 2));
    expect(siguiente_a_desbloquear(casi).length).toBeLessThanOrEqual(2);
  });

  test('puntos y estrellas: mejor de cada país una vez, desconocidos fuera', () => {
    const p = [
      { country: orden[0], best_score: 500, stars: 2 },
      { country: orden[1], best_score: 300, stars: 1 },
      { country: orden[0], best_score: 200, stars: 3 }, // repetido peor: no suma
      { country: 'Atlantida', best_score: 9999, stars: 3 },
    ];
    expect(puntos_totales(p)).toBe(800);
    expect(estrellas_totales(p)).toBe(3);
    expect(puntos_totales([])).toBe(0);
  });
});

test.describe('historia · orden de campaña congelado (idiomas, tarea 0.3)', () => {
  test('coincide con la lista fija de 176 países (no depende de ICU ni del idioma de la interfaz)', async () => {
    const fijo = (await import('./datos/orden_campana_fijo.json', { with: { type: 'json' } })).default as string[];
    expect(fijo).toHaveLength(176);
    expect(orden_campana()).toEqual(fijo);
  });

  test('hash vigente del orden (sha256, 12 primeros, unido con «|»)', async () => {
    const { createHash } = await import('node:crypto');
    expect(createHash('sha256').update(orden_campana().join('|')).digest('hex').slice(0, 12)).toBe('4a5a0f6f9aab');
  });
});
