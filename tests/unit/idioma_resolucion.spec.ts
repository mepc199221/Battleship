import { expect, test } from '@playwright/test';
import { con_prefijo, idioma_de_navegador, prefijo_de_ruta, prefijos_activos, quitar_prefijo, resolver_idioma } from '../../src/i18n/idiomas';

test.describe('idioma · resolución', () => {
  test('primera visita con navegador en inglés → inglés', () => {
    expect(resolver_idioma({ prefijo: null, guardado: null, navegador: 'en-GB' })).toBe('en');
    expect(resolver_idioma({ navegador: ['fr-FR', 'en-US'] })).toBe('en'); // primer idioma soportado de la lista
  });

  test('navegador en otro idioma o vacío → español', () => {
    expect(resolver_idioma({ guardado: null, navegador: 'fr-FR' })).toBe('es');
    expect(resolver_idioma({ navegador: undefined })).toBe('es');
    expect(resolver_idioma({ navegador: [] })).toBe('es');
    expect(idioma_de_navegador('es-MX')).toBe('es');
    expect(idioma_de_navegador('EN_us')).toBe('en');
  });

  test('el idioma guardado gana al navegador (ruta sin prefijo)', () => {
    expect(resolver_idioma({ prefijo: null, guardado: 'es', navegador: 'en-US' })).toBe('es');
    expect(resolver_idioma({ prefijo: null, guardado: 'en', navegador: 'es-ES' })).toBe('en');
  });

  test('el prefijo explícito gana al guardado', () => {
    expect(resolver_idioma({ prefijo: 'en', guardado: 'es', navegador: 'es-ES' })).toBe('en');
    expect(resolver_idioma({ prefijo: 'es', guardado: 'en', navegador: 'en-US' })).toBe('es');
  });

  test('valores inválidos se ignoran (guardado y prefijo)', () => {
    expect(resolver_idioma({ guardado: 'fr', navegador: 'en-US' })).toBe('en');
    expect(resolver_idioma({ guardado: '{"roto":', navegador: 'es-ES' })).toBe('es');
    expect(resolver_idioma({ guardado: 42, navegador: 'en' })).toBe('en');
    expect(resolver_idioma({ prefijo: 'fr', guardado: null, navegador: 'en' })).toBe('en');
    expect(resolver_idioma({ prefijo: 'EN', guardado: null, navegador: 'es' })).toBe('es'); // distingue mayúsculas: la lista es cerrada
  });

  test('prefijo de ruta: solo /es y /en como primer segmento completo', () => {
    expect(prefijo_de_ruta('/en')).toBe('en');
    expect(prefijo_de_ruta('/en/')).toBe('en');
    expect(prefijo_de_ruta('/es/sala/ABC123')).toBe('es');
    expect(prefijo_de_ruta('/fr/')).toBeNull();
    expect(prefijo_de_ruta('/enemigo')).toBeNull();
    expect(prefijo_de_ruta('/sala/en')).toBeNull();
    expect(prefijo_de_ruta('/')).toBeNull();
  });

  test('quitar_prefijo y con_prefijo conservan el resto de la ruta', () => {
    expect(quitar_prefijo('/en/sala/ABC123')).toBe('/sala/ABC123');
    expect(quitar_prefijo('/en')).toBe('/');
    expect(quitar_prefijo('/sala/ABC123')).toBe('/sala/ABC123');
    expect(con_prefijo('/', 'en')).toBe('/en/');
    expect(con_prefijo('/sala/ABC123', 'en')).toBe('/en/sala/ABC123');
    expect(con_prefijo('/es/sala/ABC123', 'en')).toBe('/en/sala/ABC123');
  });

  test('los prefijos solo se escriben con base raíz (no en file://, Capacitor ni base relativa)', () => {
    expect(prefijos_activos('/')).toBe(true);
    expect(prefijos_activos('./')).toBe(false);
    expect(prefijos_activos('/Battleship/')).toBe(false);
  });
});
