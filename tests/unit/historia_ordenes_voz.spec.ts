import { expect, test } from '@playwright/test';
import { analizar_orden, elegir_objetivo, normalizar, type orden_voz } from '../../src/components/historia/ordenes_voz';

const carril = (c: -1 | 0 | 1): orden_voz => ({ tipo: 'carril', carril: c });
const dispara = (objetivo: 'cercano' | 'misil' | 'barco' | 'roca' | 'jefe'): orden_voz => ({ tipo: 'disparar', objetivo });

test.describe('normalizar', () => {
  test('quita tildes, signos y mayúsculas', () => {
    expect(normalizar('  ¡¡Dispará   AL Misil!! ')).toBe('dispara al misil');
    expect(normalizar('Peñasco, Izquierda.')).toBe('penasco izquierda');
    expect(normalizar('ÁÉÍÓÚ')).toBe('aeiou');
  });
});

test.describe('analizar_orden: carriles', () => {
  const casos: [string, orden_voz][] = [
    ['izquierda', carril(-1)],
    ['Izquierda.', carril(-1)],
    ['a la izquierda', carril(-1)],
    ['mueve a la izquierda', carril(-1)],
    ['muévete a la izquierda', carril(-1)],
    ['ve a la izquierda por favor', carril(-1)],
    ['gira a babor', carril(-1)],
    ['derecha', carril(1)],
    ['A LA DERECHA', carril(1)],
    ['mueve a la derecha', carril(1)],
    ['mueve el barco a la derecha', carril(1)],
    ['derecha!', carril(1)],
    ['estribor', carril(1)],
    ['centro', carril(0)],
    ['al centro', carril(0)],
    ['al medio', carril(0)],
    ['en el medio', carril(0)],
    ['vuelve al centro', carril(0)],
    ['centrar', carril(0)],
    ['carril central', carril(0)],
  ];
  for (const [frase, esperado] of casos) test(`«${frase}»`, () => expect(analizar_orden(frase)).toEqual(esperado));

  test('izquierda y derecha a la vez es ambiguo', () => {
    expect(analizar_orden('izquierda derecha').tipo).toBe('desconocida');
  });
});

test.describe('analizar_orden: disparos', () => {
  const casos: [string, orden_voz][] = [
    ['dispara', dispara('cercano')],
    ['Dispara!', dispara('cercano')],
    ['disparar', dispara('cercano')],
    ['dispará', dispara('cercano')],
    ['fuego', dispara('cercano')],
    ['¡Fuego!', dispara('cercano')],
    ['ataca', dispara('cercano')],
    ['atacar', dispara('cercano')],
    ['dispara al más cercano', dispara('cercano')],
    ['dispara al mas cercano', dispara('cercano')],
    ['el más cercano', dispara('cercano')],
    ['el mas cercano', dispara('cercano')],
    ['dispara al barco', dispara('barco')],
    ['disparar al barco', dispara('barco')],
    ['fuego al barco', dispara('barco')],
    ['ataca al buque', dispara('barco')],
    ['dispara a la roca', dispara('roca')],
    ['dispara a las rocas', dispara('roca')],
    ['destruye la roca', dispara('roca')],
    ['dispara al peñasco', dispara('roca')],
    ['dispara al penasco', dispara('roca')],
    ['dispara al misil', dispara('misil')],
    ['derriba el misil', dispara('misil')],
    ['derribar el misil', dispara('misil')],
    ['DERRIBA EL MISIL', dispara('misil')],
    ['fuego al cohete', dispara('misil')],
    ['dispara al jefe', dispara('jefe')],
    ['ataca al portaaviones', dispara('jefe')],
  ];
  for (const [frase, esperado] of casos) test(`«${frase}»`, () => expect(analizar_orden(frase)).toEqual(esperado));

  test('dos tipos a la vez no se adivinan', () => {
    expect(analizar_orden('dispara al barco y al misil').tipo).toBe('desconocida');
  });
  test('«alto el fuego» pausa, no dispara', () => {
    expect(analizar_orden('alto el fuego')).toEqual({ tipo: 'pausa' });
  });
});

test.describe('analizar_orden: pausa, continuar y ruido', () => {
  for (const f of ['pausa', 'Pausa.', 'pausar', 'pausar el juego', 'detente']) test(`pausa «${f}»`, () => expect(analizar_orden(f)).toEqual({ tipo: 'pausa' }));
  for (const f of ['continuar', 'continúa', 'continuar la ruta', 'reanudar', 'sigue']) test(`continuar «${f}»`, () => expect(analizar_orden(f)).toEqual({ tipo: 'continuar' }));
  for (const f of ['', '   ', 'hola', 'buenos días mi general', 'qué hora es', 'cinco']) {
    test(`desconocida «${f}»`, () => expect(analizar_orden(f)).toEqual({ tipo: 'desconocida', texto: f.trim() }));
  }
  test('el texto original se conserva en las desconocidas', () => {
    expect(analizar_orden('  Buenos días  ')).toEqual({ tipo: 'desconocida', texto: 'Buenos días' });
  });
});

// z: 1 = horizonte, 0 = el barco. y = 0.4 + 0.46 * (1 - z), así que menor z = mayor y.
const o = (id: number, tipo: 'roca' | 'barco' | 'misil' | 'jefe', z: number) => ({ id, tipo, z, x: 0 });

test.describe('elegir_objetivo', () => {
  test('sin objetos no hay objetivo', () => {
    expect(elegir_objetivo([], 'cercano')).toBeNull();
    expect(elegir_objetivo([], 'misil')).toBeNull();
  });
  test('el más cercano es el de menor z (mayor y)', () => {
    const lista = [o(1, 'roca', 0.8), o(2, 'barco', 0.3), o(3, 'misil', 0.6)];
    expect(elegir_objetivo(lista, 'cercano')?.id).toBe(2);
  });
  test('con un tipo se ignora el resto aunque estén más cerca', () => {
    const lista = [o(1, 'roca', 0.1), o(2, 'barco', 0.3), o(3, 'misil', 0.6), o(4, 'misil', 0.4)];
    expect(elegir_objetivo(lista, 'misil')?.id).toBe(4);
    expect(elegir_objetivo(lista, 'roca')?.id).toBe(1);
    expect(elegir_objetivo(lista, 'barco')?.id).toBe(2);
  });
  test('sin objetos de ese tipo, null', () => {
    expect(elegir_objetivo([o(1, 'roca', 0.5)], 'misil')).toBeNull();
    expect(elegir_objetivo([o(1, 'roca', 0.5)], 'jefe')).toBeNull();
  });
  test('a igual distancia: misil antes que barco y barco antes que roca', () => {
    expect(elegir_objetivo([o(1, 'roca', 0.5), o(2, 'barco', 0.5), o(3, 'misil', 0.5)], 'cercano')?.id).toBe(3);
    expect(elegir_objetivo([o(1, 'roca', 0.5), o(2, 'barco', 0.5)], 'cercano')?.id).toBe(2);
    expect(elegir_objetivo([o(1, 'barco', 0.5), o(2, 'roca', 0.5)], 'cercano')?.id).toBe(1);
  });
  test('casi a igual distancia (dentro de la tolerancia) también desempata por amenaza', () => {
    expect(elegir_objetivo([o(1, 'roca', 0.5), o(2, 'misil', 0.51)], 'cercano')?.id).toBe(2);
    expect(elegir_objetivo([o(1, 'misil', 0.51), o(2, 'roca', 0.5)], 'cercano')?.id).toBe(1);
  });
  test('claramente más cerca gana aunque sea menos amenazante', () => {
    expect(elegir_objetivo([o(1, 'misil', 0.9), o(2, 'roca', 0.2)], 'cercano')?.id).toBe(2);
  });
  test('misma amenaza y distancia: el primero', () => {
    expect(elegir_objetivo([o(1, 'roca', 0.5), o(2, 'roca', 0.5)], 'cercano')?.id).toBe(1);
  });
});

test('radio: «radio», «usa el radio» y «ráfaga» lanzan el Radio; «misiles» sigue siendo un objetivo', async () => {
  const { analizar_orden } = await import('../../src/components/historia/ordenes_voz');
  for (const f of ['radio', 'Usa el radio', 'lanza la ráfaga', '¡Radio!']) expect(analizar_orden(f)).toEqual({ tipo: 'radio' });
  expect(analizar_orden('dispara al misil')).toEqual({ tipo: 'disparar', objetivo: 'misil' });
});
