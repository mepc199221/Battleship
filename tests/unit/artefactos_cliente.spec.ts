import { expect, test } from '@playwright/test';
import { catalogo_fase1 } from '../../src/engine/artefactos/catalogo';
import { clasificar_fallo, es_fallo_de_red, mensaje_error, nueva_idem_key } from '../../src/online/artefactos/artefactos_api';
import { crear_mock_artefactos_api } from '../../src/online/artefactos/mock_artefactos_api';
import { errores, items, moneda, motivos, texto_anclas, texto_precio } from '../../src/online/artefactos/textos';
import { errores_artefactos } from '../../src/online/artefactos/types';
import { api_error } from '../../src/online/http';

test('cada artículo del catálogo tiene nombre y descripción, y cada código de error un mensaje', () => {
  for (const i of catalogo_fase1) {
    expect(items[i.id]?.nombre, i.id).toBeTruthy();
    expect(items[i.id]?.descripcion, i.id).toBeTruthy();
  }
  for (const code of Object.keys(errores_artefactos)) expect(errores[code], code).toBeTruthy();
  for (const m of ['historia_conquista', 'historia_estrella', 'historia_repeticion', 'bonificacion_diaria', 'gasto_articulo']) expect(motivos[m], m).toBeTruthy();
});

test('la moneda es una sola constante: singular, plural y símbolo', () => {
  expect(moneda).toEqual({ simbolo: '⚓', uno: 'Ancla', otros: 'Anclas' });
  expect(texto_anclas(1)).toBe('1 Ancla');
  expect(texto_anclas(0)).toBe('0 Anclas');
  expect(texto_precio(150)).toBe('150 ⚓ Anclas');
});

test('mensaje_error traduce por código y distingue red de servidor y sesión', () => {
  expect(mensaje_error(new api_error('insufficient_funds', 'x', 402))).toBe(errores.insufficient_funds);
  expect(mensaje_error(new api_error('rate_limited', 'x', 429, 7))).toContain('7 s');
  expect(mensaje_error(new api_error('codigo_raro', 'x', 500))).toBe(errores.generico);
  expect(mensaje_error(new TypeError('Failed to fetch'))).toBe(errores.sin_conexion);
  expect(clasificar_fallo(new api_error('unauthenticated', 'x', 401))).toBe('sesion');
  expect(clasificar_fallo(new api_error('internal_error', 'x', 500))).toBe('servidor');
  expect(clasificar_fallo(new TypeError('x'))).toBe('red');
  expect(es_fallo_de_red(new TypeError('x'))).toBe(true);
  expect(es_fallo_de_red(new api_error('x', 'x', 500))).toBe(false);
  // el mensaje nunca incluye el texto interno del servidor
  expect(mensaje_error(new api_error('internal_error', 'detalle interno', 500))).not.toContain('detalle interno');
});

test('nueva_idem_key genera claves con formato de UUID y distintas', () => {
  const a = nueva_idem_key();
  expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  expect(nueva_idem_key()).not.toBe(a);
});

test('el simulado acepta lo que envía el cliente (compra y reintento idempotente)', async () => {
  const mock = crear_mock_artefactos_api({ saldo_inicial: 500 });
  const k = nueva_idem_key();
  const r1 = await mock.request<{ balance: number; replay: boolean }>('POST', '/api/artefactos/comprar', { item_id: 'radio', qty: 2, idem_key: k });
  const r2 = await mock.request<{ balance: number; replay: boolean }>('POST', '/api/artefactos/comprar', { item_id: 'radio', qty: 2, idem_key: k });
  expect(r1).toMatchObject({ balance: 100, replay: false });
  expect(r2).toMatchObject({ balance: 100, replay: true });
});
