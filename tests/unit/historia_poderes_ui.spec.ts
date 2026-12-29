import { expect, test } from '@playwright/test';
import { analizar_orden } from '../../src/components/historia/ordenes_voz';
import { equipados_de, estado_de, poder_de_tecla, texto_estado, texto_rechazo, type instantanea_poderes } from '../../src/components/historia/poderes';
import { catalogo_fase2 } from '../../src/engine/artefactos/catalogo';
import { items, items_en, texto_item } from '../../src/online/artefactos/textos';

const base = (o: Partial<instantanea_poderes> = {}): instantanea_poderes => ({
  equipados: ['escudo', 'rayo'],
  reservas: { escudo: 1, fuego: 0, hielo: 0, rayo: 1, corrosion: 0 },
  puede: { escudo: true, fuego: false, hielo: false, rayo: true, corrosion: false },
  enfria_ms: 0, fuego_restante_ms: 0, hielo_restante_ms: 0, escudo_restante: 0, absorbidos: 0, objetivos: 3, ...o,
});

test.describe('voz de poderes', () => {
  const casos: [string, unknown][] = [
    ['escudo', { tipo: 'poder', poder: 'escudo', objetivo: 'cercano' }],
    ['activa el escudo', { tipo: 'poder', poder: 'escudo', objetivo: 'cercano' }],
    ['hielo', { tipo: 'poder', poder: 'hielo', objetivo: 'cercano' }],
    ['ola de hielo', { tipo: 'poder', poder: 'hielo', objetivo: 'cercano' }],
    ['rayo', { tipo: 'poder', poder: 'rayo', objetivo: 'cercano' }],
    ['rayo al jefe', { tipo: 'poder', poder: 'rayo', objetivo: 'jefe' }],
    ['Corrosión', { tipo: 'poder', poder: 'corrosion', objetivo: 'cercano' }],
    ['corrosión al barco', { tipo: 'poder', poder: 'corrosion', objetivo: 'barco' }],
    ['poder de fuego', { tipo: 'poder', poder: 'fuego', objetivo: 'cercano' }],
    ['usa fuego', { tipo: 'poder', poder: 'fuego', objetivo: 'cercano' }],
    ['munición incendiaria', { tipo: 'poder', poder: 'fuego', objetivo: 'cercano' }],
    ['fuego', { tipo: 'disparar', objetivo: 'cercano' }],
    ['alto el fuego', { tipo: 'pausa' }],
    ['rayo al barco y al misil', { tipo: 'desconocida', texto: 'rayo al barco y al misil' }],
    ['escudo y hielo', { tipo: 'desconocida', texto: 'escudo y hielo' }],
  ];
  for (const [frase, esperado] of casos) test(`«${frase}»`, () => expect(analizar_orden(frase)).toEqual(esperado));
});

test('teclas 1 a 5 y equipo', () => {
  expect(['1', '2', '3', '4', '5', '6', 'r'].map(poder_de_tecla)).toEqual(['escudo', 'fuego', 'hielo', 'rayo', 'corrosion', null, null]);
  expect(equipados_de({ rayo: 1, escudo: 1, radio: 2 })).toEqual(['escudo', 'rayo']);
  expect(equipados_de(undefined)).toEqual([]);
});

test('estado de los botones', () => {
  expect(estado_de('escudo', base(), null)).toBe('listo');
  expect(estado_de('escudo', base({ escudo_restante: 1 }), null)).toBe('activo');
  expect(texto_estado('escudo', 'activo', base({ escudo_restante: 1 }))).toContain('1 impacto');
  expect(estado_de('rayo', base({ enfria_ms: 1200 }), null)).toBe('enfriando');
  expect(texto_estado('rayo', 'enfriando', base({ enfria_ms: 1200 }))).toBe('enfría 1,2 s');
  expect(estado_de('rayo', base({ objetivos: 0 }), null)).toBe('sin_objetivos');
  expect(estado_de('rayo', base(), 'rayo')).toBe('apuntando');
  expect(estado_de('rayo', base({ reservas: { escudo: 1, fuego: 0, hielo: 0, rayo: 0, corrosion: 0 } }), null)).toBe('agotado');
  expect(estado_de('hielo', base({ hielo_restante_ms: 3000 }), null)).toBe('activo');
  expect(texto_rechazo('rayo', 'sin_objetivos', 'Rayo', 0)).toContain('no se gastó');
});

test('textos es/en de los 5 artículos nuevos, sin datos sensibles', () => {
  for (const i of catalogo_fase2) {
    expect(items[i.id]?.nombre.length, i.id).toBeGreaterThan(2);
    expect(items[i.id]?.descripcion.length).toBeGreaterThan(20);
    expect(items[i.id]?.efecto?.length).toBeGreaterThan(2);
    expect(items_en[i.id].nombre).not.toBe(items[i.id].nombre);
    expect(texto_item(i.id, 'en').descripcion).toBe(items_en[i.id].descripcion);
    expect(texto_item(i.id, 'es').descripcion).toBe(items[i.id].descripcion);
  }
});
