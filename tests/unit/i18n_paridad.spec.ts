import { expect, test } from '@playwright/test';
import { en } from '../../src/i18n/textos/en';
import { es } from '../../src/i18n/textos/es';
import { interpolar, pseudo_localizar, traducir, traducir_plural } from '../../src/i18n/traducir';

const marcadores = (t: string) => [...t.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const claves_es = Object.keys(es);
const claves_en = Object.keys(en);

test.describe('i18n · paridad es/en', () => {
  test('mismas claves en los dos diccionarios (no falta ni sobra ninguna)', () => {
    expect(claves_es.filter((k) => !claves_en.includes(k))).toEqual([]);
    expect(claves_en.filter((k) => !claves_es.includes(k))).toEqual([]);
  });

  test('mismos marcadores {param} en cada clave', () => {
    for (const k of claves_es) expect(marcadores((en as Record<string, string>)[k]), k).toEqual(marcadores((es as Record<string, string>)[k]));
  });

  test('plurales completos: cada _one tiene su _other y al revés, en ambos idiomas', () => {
    for (const dic of [es, en] as Record<string, string>[]) {
      for (const k of Object.keys(dic)) {
        if (k.endsWith('_one')) expect(dic[k.replace(/_one$/, '_other')], k).toBeDefined();
        if (k.endsWith('_other')) expect(dic[k.replace(/_other$/, '_one')], k).toBeDefined();
      }
    }
  });

  test('claves con formato <area>.<pantalla>.<elemento> y sin textos vacíos', () => {
    for (const k of claves_es) expect(k, k).toMatch(/^[a-z0-9_]+(\.[a-z0-9_]+)+$/);
    for (const v of [...Object.values(es), ...Object.values(en)]) expect(v.trim().length).toBeGreaterThan(0);
  });

  test('la moneda es «Anclas»/«Anchors» con plural', () => {
    const d = es as Record<string, string>, e = en as Record<string, string>;
    expect([d['moneda.nombre_one'], d['moneda.nombre_other']]).toEqual(['Ancla', 'Anclas']);
    expect([e['moneda.nombre_one'], e['moneda.nombre_other']]).toEqual(['Anchor', 'Anchors']);
  });

  test('marca «Batalla Naval» en ambos idiomas', () => {
    expect(en['meta.titulo']).toContain('Batalla Naval');
    expect(en['home.pie']).toContain('Batalla Naval');
  });
});

test.describe('i18n · traducir', () => {
  const d = es as Record<string, string>, e = en as Record<string, string>;

  test('interpola marcadores y deja los que faltan visibles', () => {
    expect(interpolar('Hola {a} y {b}', { a: 1 })).toBe('Hola 1 y {b}');
    expect(traducir(d, d, 'home.creditos', { version: '9.9' })).toBe('v9.9 · por Miguel Pérez');
  });

  test('cae al español si falta la clave y a la propia clave si no existe en ninguno', () => {
    expect(traducir({}, d, 'home.boton.cpu')).toBe(d['home.boton.cpu']);
    expect(traducir({}, {}, 'x.y.z')).toBe('x.y.z');
  });

  test('plurales con Intl.PluralRules (es y en)', () => {
    expect(traducir_plural(d, d, 'es', 'moneda.nombre', 1)).toBe('Ancla');
    expect(traducir_plural(d, d, 'es', 'moneda.nombre', 3)).toBe('Anclas');
    expect(traducir_plural(e, d, 'en', 'moneda.nombre', 1)).toBe('Anchor');
    expect(traducir_plural(e, d, 'en', 'moneda.nombre', 0)).toBe('Anchors');
  });

  test('pseudo-localización conserva los marcadores y alarga', () => {
    const p = pseudo_localizar('Hola {nombre}');
    expect(p).toContain('{nombre}');
    expect(p.length).toBeGreaterThan('Hola {nombre}'.length);
  });
});
