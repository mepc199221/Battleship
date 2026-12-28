import { randomBytes } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { cifrado_error, cifrar_para_usuario, descifrar_para_usuario, seudonimo_usuario } from '../../api/_lib/cifrado/usuario';

const k1 = randomBytes(32);
const k2 = randomBytes(32);
const o = { claves: { 1: k1 } };
// Identificadores de usuario de PRUEBA, generados en cada ejecución (nada fijo en el repositorio).
const ua = `u_${randomBytes(6).toString('hex')}`;
const ub = `u_${randomBytes(6).toString('hex')}`;
const datos = { tipo: 'compra', cantidad: 120, ref: randomBytes(4).toString('hex') };

test.describe('cifrado por usuario (regla de datos sensibles)', () => {
  test('ida y vuelta, y el paquete no contiene el id ni los datos en claro', () => {
    const p = cifrar_para_usuario(ua, 'libro', datos, o);
    expect(descifrar_para_usuario(ua, 'libro', p, o)).toEqual(datos);
    expect(p).not.toContain(ua);
    expect(p).not.toContain('compra');
    expect(p).not.toContain(String(datos.ref));
    expect(p.startsWith('bn1.1.')).toBe(true);
  });
  test('el mismo dato cifrado dos veces da paquetes distintos (nonce aleatorio)', () => {
    const a = cifrar_para_usuario(ua, 'libro', datos, o);
    const b = cifrar_para_usuario(ua, 'libro', datos, o);
    expect(a).not.toBe(b);
    expect(new Set(Array.from({ length: 200 }, () => cifrar_para_usuario(ua, 'libro', 1, o).split('.')[2])).size).toBe(200);
  });
  test('otro usuario, otro propósito o un paquete alterado NO descifran', () => {
    const p = cifrar_para_usuario(ua, 'libro', datos, o);
    expect(() => descifrar_para_usuario(ub, 'libro', p, o)).toThrow(cifrado_error);
    expect(() => descifrar_para_usuario(ua, 'recarga', p, o)).toThrow(cifrado_error);
    const partes = p.split('.');
    const alterado = [...partes.slice(0, 3), partes[3].slice(0, -2) + (partes[3].endsWith('AA') ? 'BB' : 'AA')].join('.');
    expect(() => descifrar_para_usuario(ua, 'libro', alterado, o)).toThrow(cifrado_error);
    expect(() => descifrar_para_usuario(ua, 'libro', 'basura', o)).toThrow(cifrado_error);
    expect(() => descifrar_para_usuario(ua, 'libro', `bn1.1.${partes[2]}.corto`, o)).toThrow(cifrado_error);
  });
  test('sin la clave maestra (o con otra) no se puede descifrar, y el error no revela nada', () => {
    const p = cifrar_para_usuario(ua, 'libro', datos, o);
    expect(() => descifrar_para_usuario(ua, 'libro', p, { claves: { 1: k2 } })).toThrow(cifrado_error);
    try {
      cifrar_para_usuario(ua, 'libro', datos, { claves: {} });
    } catch (e) {
      expect((e as Error).message).toBe('cifrado_no_configurado');
      expect(String((e as Error).stack)).not.toContain(ua);
    }
  });
  test('entradas inválidas y claves cortas se rechazan', () => {
    expect(() => cifrar_para_usuario('', 'libro', 1, o)).toThrow(cifrado_error);
    expect(() => cifrar_para_usuario(ua, 'pro pósito!', 1, o)).toThrow(cifrado_error);
    const previo = process.env.CIFRADO_MAESTRA;
    process.env.CIFRADO_MAESTRA = Buffer.from('corta').toString('base64');
    try {
      expect(() => cifrar_para_usuario(ua, 'libro', 1)).toThrow(cifrado_error);
    } finally {
      if (previo === undefined) delete process.env.CIFRADO_MAESTRA;
      else process.env.CIFRADO_MAESTRA = previo;
    }
  });
  test('rotación: lo cifrado con la versión 1 sigue abriéndose cuando ya se cifra con la 2', () => {
    const viejo = cifrar_para_usuario(ua, 'libro', datos, { claves: { 1: k1 } });
    const ambas = { claves: { 1: k1, 2: k2 } };
    const nuevo = cifrar_para_usuario(ua, 'libro', datos, ambas);
    expect(nuevo.startsWith('bn1.2.')).toBe(true);
    expect(descifrar_para_usuario(ua, 'libro', viejo, ambas)).toEqual(datos);
    expect(descifrar_para_usuario(ua, 'libro', nuevo, ambas)).toEqual(datos);
  });
  test('seudónimo: estable, distinto por usuario y propósito, y sin el id', () => {
    const a1 = seudonimo_usuario(ua, 'libro', o);
    expect(seudonimo_usuario(ua, 'libro', o)).toBe(a1);
    expect(seudonimo_usuario(ub, 'libro', o)).not.toBe(a1);
    expect(seudonimo_usuario(ua, 'recarga', o)).not.toBe(a1);
    expect(seudonimo_usuario(ua, 'libro', { claves: { 1: k2 } })).not.toBe(a1);
    expect(a1).toHaveLength(22);
    expect(a1).not.toContain(ua);
  });
});
