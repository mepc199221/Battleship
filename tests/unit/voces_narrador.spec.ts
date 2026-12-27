import { expect, test } from '@playwright/test';
import { elegir_voz, es_espanol, filtrar_voces, rango_acento, rango_calidad, type voz_info } from '../../src/services/voces_narrador';

const v = (name: string, lang: string, voiceURI = name): voz_info => ({ name, lang, voiceURI });

test.describe('Selección de voces del modo narrativo', () => {
  test('solo deja las voces en español', () => {
    const lista = filtrar_voces([v('Alex', 'en-US'), v('Paulina', 'es-MX'), v('Hortense', 'fr-FR'), v('Jorge', 'es_ES')]);
    expect(lista.map((x) => x.name).sort()).toEqual(['Jorge', 'Paulina']);
    expect(es_espanol('ES-mx')).toBe(true);
    expect(es_espanol('en-US')).toBe(false);
  });

  test('Latinoamérica va antes que España', () => {
    const lista = filtrar_voces([v('A', 'es-ES'), v('B', 'es-AR'), v('C', 'es-US'), v('D', 'es-419'), v('E', 'es-MX')]);
    expect(lista.map((x) => x.lang)).toEqual(['es-MX', 'es-419', 'es-US', 'es-AR', 'es-ES']);
    expect(rango_acento('es-ES')).toBeGreaterThan(rango_acento('es-CO'));
  });

  test('las voces neurales o naturales van antes que las locales básicas', () => {
    const lista = filtrar_voces([
      v('Microsoft Sabina - Spanish (Mexico)', 'es-MX'),
      v('Microsoft Dalia Online (Natural) - Spanish (Mexico)', 'es-MX'),
      v('Google español de Estados Unidos', 'es-US'),
      v('Microsoft Elvira Online (Natural) - Spanish (Spain)', 'es-ES'),
    ]);
    expect(lista[0].name).toContain('Dalia');
    expect(lista[lista.length - 1].name).toContain('Sabina');
    expect(rango_calidad({ name: 'Paulina' })).toBe(1);
  });

  test('las voces descartadas desaparecen y la elegida se respeta o cae a la automática', () => {
    const voces = [v('Dalia Online (Natural)', 'es-MX', 'dalia'), v('Paulina', 'es-MX', 'paulina')];
    expect(elegir_voz(voces, 'paulina')?.voiceURI).toBe('paulina');
    expect(elegir_voz(voces, 'paulina', new Set(['paulina']))?.voiceURI).toBe('dalia');
    expect(elegir_voz(voces, 'no-existe')?.voiceURI).toBe('dalia');
    expect(elegir_voz(voces, null, new Set(['dalia', 'paulina']))).toBeUndefined();
    expect(filtrar_voces([v('X', 'es-MX', 'x'), v('X bis', 'es-MX', 'x')])).toHaveLength(1);
  });
});
