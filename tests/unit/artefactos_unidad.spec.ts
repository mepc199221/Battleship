import { randomBytes, randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { crear_cripto } from '../../api/_lib/artefactos/cripto';
import { calcular_bonificacion, calcular_premio, catalogo_fase1, dia_anterior } from '../../src/engine/artefactos/catalogo';
import { validar_equipo } from '../../src/engine/artefactos/equipo';
import { Simulacion, simular_ruta } from '../../src/engine/historia';
import { crear_mock_artefactos_api } from '../../src/online/artefactos/mock_artefactos_api';

const base = { nivel: 2 as const, estrellas: 2, completada: true, estrellas_previas: null, ganado_hoy: 0, repeticion_hoy: 0 };

test.describe('economía de Anclas', () => {
  test('conquista, estrellas nuevas y repetición', () => {
    expect(calcular_premio(base).asientos).toEqual([{ reason: 'historia_conquista', importe: 200 }, { reason: 'historia_estrella', importe: 60 }]);
    expect(calcular_premio({ ...base, estrellas_previas: 2 }).asientos).toEqual([{ reason: 'historia_repeticion', importe: 20 + 20 + 20 }]);
    expect(calcular_premio({ ...base, estrellas_previas: 1 }).asientos).toEqual([{ reason: 'historia_estrella', importe: 30 }]);
    expect(calcular_premio({ ...base, completada: false }).total).toBe(0);
  });
  test('topes: 400/día global y 150/día de repetición', () => {
    const p = calcular_premio({ ...base, ganado_hoy: 380 });
    expect(p).toMatchObject({ total: 20, tope_diario: true });
    expect(calcular_premio({ ...base, ganado_hoy: 400 })).toMatchObject({ total: 0, asientos: [], tope_diario: true });
    expect(calcular_premio({ ...base, estrellas_previas: 2, repeticion_hoy: 140 }).total).toBe(10);
  });
  test('bonificación: racha, ciclo y reinicio', () => {
    expect(calcular_bonificacion(null, 0, '2027-01-05')).toEqual({ puede: true, racha: 1, importe: 25 });
    expect(calcular_bonificacion('2027-01-04', 6, '2027-01-05')).toEqual({ puede: true, racha: 7, importe: 75 });
    expect(calcular_bonificacion('2027-01-04', 7, '2027-01-05').racha).toBe(1);
    expect(calcular_bonificacion('2027-01-03', 5, '2027-01-05').racha).toBe(1);
    expect(calcular_bonificacion('2027-01-05', 3, '2027-01-05').puede).toBe(false);
    expect(dia_anterior('2027-03-01')).toBe('2027-02-28');
  });
  test('catálogo: ids únicos, precios positivos y sin nombres', () => {
    expect(new Set(catalogo_fase1.map((i) => i.id)).size).toBe(catalogo_fase1.length);
    expect(catalogo_fase1.every((i) => i.price > 0 && (!i.permanent || i.max_stock === 1))).toBe(true);
    expect(JSON.stringify(catalogo_fase1)).not.toMatch(/name|nombre/i);
  });
});

test.describe('equipo de historia', () => {
  test('límites', () => {
    expect(validar_equipo(undefined)).toEqual({ ok: true, equipo: [] });
    expect(validar_equipo([{ item_id: 'radio', qty: 2 }, { item_id: 'reparacion', qty: 2 }]).ok).toBe(true);
    for (const m of [[{ item_id: 'radio', qty: 3 }], [{ item_id: 'radio', qty: 1 }, { item_id: 'radio', qty: 1 }], [{ item_id: 'inventado', qty: 1 }], [{ item_id: 'radio', qty: 1.5 }], [{ item_id: 'radio', qty: 1, x: 1 }], {}, [null]]) {
      expect(validar_equipo(m).ok, JSON.stringify(m)).toBe(false);
    }
  });
});

test.describe('motor: equipo comprado', () => {
  test('Radio equipado entra en la bodega y Reparación cura 2 con tope 5 y enfriamiento', () => {
    const sim = new Simulacion(123, 1, { radio: 2, reparacion: 2 });
    expect(sim.bodega).toBe(2);
    sim.casco = 2;
    expect(sim.usar_reparacion()).toBe(true);
    expect(sim.casco).toBe(4);
    expect(sim.usar_reparacion()).toBe(false); // enfriamiento
    expect(sim.registro_usos).toEqual([{ t: 0, item: 'reparacion' }]);
    const tope = new Simulacion(1, 1, { reparacion: 1 });
    tope.usar_reparacion();
    expect(tope.casco).toBe(5);
  });
  test('la reejecución con equipo es determinista; sin equipo, usos de reparación/radio se ignoran', () => {
    const e = { semilla: 77, nivel: 1 as const, disparos: [], carriles: [], usos: [{ t: 500 }, { t: 4000, item: 'reparacion' as const }], equipo: { radio: 1, reparacion: 1 } };
    const a = simular_ruta(e);
    expect(simular_ruta(e)).toEqual(a);
    expect(a).toMatchObject({ radios_usados: 1, reparaciones_usadas: 1 });
    const sin = simular_ruta({ ...e, equipo: undefined });
    expect(sin).toMatchObject({ radios_usados: 0, reparaciones_usadas: 0 });
  });
});

test.describe('cifrado de artefactos', () => {
  const c = crear_cripto({ claves: { 1: randomBytes(32) } });
  const a = randomUUID();
  const b = randomUUID();
  test('ida y vuelta, nonce aleatorio, otro usuario o propósito no abre', () => {
    const p1 = c.sellar_importe(a, 123);
    expect(p1).not.toBe(c.sellar_importe(a, 123));
    expect(c.abrir_importe(a, p1)).toBe(123);
    expect(() => c.abrir_importe(b, p1)).toThrow();
    expect(() => c.abrir_estado(a, p1)).toThrow();
    expect(p1).not.toContain('123');
  });
  test('índices ciegos: deterministas por usuario y propósito, distintos entre usuarios, sin el valor', () => {
    const v = randomUUID();
    expect(c.indice_ref(a, v)).toBe(c.indice_ref(a, v));
    expect(c.indice_ref(a, v)).not.toBe(c.indice_ref(b, v));
    expect(c.indice_ref(a, v)).not.toBe(c.indice_idem(a, v));
    expect(c.indice_ref(a, v)).not.toContain(v);
    expect(c.traza(a)).not.toContain(a);
  });
  test('rotación: el índice ciego no cambia al añadir una clave nueva y lo antiguo se abre', () => {
    const k1 = randomBytes(32);
    const v1 = crear_cripto({ claves: { 1: k1 } });
    const v2 = crear_cripto({ claves: { 1: k1, 2: randomBytes(32) } });
    const p = v1.sellar_estado(a, { s: 5, d: '2027-01-01', g: 0, r: 0, k: 0, u: null });
    expect(v2.abrir_estado(a, p).s).toBe(5);
    expect(v2.indice_ref(a, 'x')).toBe(v1.indice_ref(a, 'x'));
  });
  test('sin clave: error genérico sin datos', () => {
    const sin = crear_cripto({ claves: {} });
    let lanzo = false;
    try { sin.sellar_importe(a, 1); } catch (e) { lanzo = true; expect(String((e as Error).message)).not.toContain(a); expect((e as { code: string }).code).toBe('config_error'); }
    expect(lanzo).toBe(true);
  });
});

test.describe('simulado del cliente', () => {
  test('mismo contrato: compra idempotente, saldo, equipar y bonificación', async () => {
    const m = crear_mock_artefactos_api({ saldo_inicial: 300 });
    const k = randomUUID();
    const r = await m.request<{ balance: number; replay: boolean }>('POST', '/api/artefactos/comprar', { item_id: 'radio', qty: 1, idem_key: k });
    expect(r).toMatchObject({ balance: 100, replay: false });
    expect(await m.request('POST', '/api/artefactos/comprar', { item_id: 'radio', qty: 1, idem_key: k })).toMatchObject({ balance: 100, replay: true });
    await expect(m.request('POST', '/api/artefactos/comprar', { item_id: 'camu_niebla', qty: 1, idem_key: randomUUID() })).rejects.toMatchObject({ code: 'insufficient_funds', status: 402 });
    expect(await m.request('POST', '/api/artefactos/bonificacion')).toMatchObject({ amount: 25, streak: 1, balance: 125 });
    await expect(m.request('POST', '/api/artefactos/bonificacion')).rejects.toMatchObject({ code: 'already_claimed' });
  });
});

test('las Anclas no se ganan jugando: por defecto calcular_premio_vigente no paga y con el interruptor aplica la fórmula', async () => {
  const { calcular_premio_vigente } = await import('../../src/engine/artefactos/catalogo');
  const e = { nivel: 2 as const, estrellas: 3, completada: true, estrellas_previas: null, ganado_hoy: 0, repeticion_hoy: 0 };
  expect(calcular_premio_vigente(e, false)).toEqual({ asientos: [], total: 0, tope_diario: false });
  expect(calcular_premio_vigente(e, true).total).toBeGreaterThan(0);
});
