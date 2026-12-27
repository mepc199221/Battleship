import { expect, test } from '@playwright/test';
import { ApiError } from '../../api/_lib/errores';
import { correo_tecnico, normalizar_usuario, usuario_de_correo, validar_clave, validar_usuario } from '../../api/_lib/auth_usuario';

function codigo(f: () => unknown): string | null {
  try {
    f();
    return null;
  } catch (e) {
    return e instanceof ApiError ? e.code : 'otro';
  }
}

test.describe('validar_usuario', () => {
  test('normaliza a minúsculas', () => {
    expect(validar_usuario('Capitan_7')).toBe('capitan_7');
    expect(validar_usuario('  ABC  ')).toBe('abc');
  });
  test('límites 3 y 14', () => {
    expect(validar_usuario('abc')).toBe('abc');
    expect(validar_usuario('a'.repeat(14))).toBe('a'.repeat(14));
    expect(codigo(() => validar_usuario('ab'))).toBe('usuario_invalido');
    expect(codigo(() => validar_usuario('a'.repeat(15)))).toBe('usuario_invalido');
  });
  test('rechaza espacios, símbolos, acentos y tipos no texto', () => {
    for (const malo of ['con espacio', 'a-b-c', 'ñandu', 'a.b.c', 'a@b', 'ab\n', '😀😀😀', '']) expect(codigo(() => validar_usuario(malo)), malo).toBe('usuario_invalido');
    for (const malo of [undefined, null, 123, {}, ['abc']]) expect(codigo(() => validar_usuario(malo))).toBe('usuario_invalido');
  });
  test('el mensaje indica la regla incumplida', () => {
    expect(() => validar_usuario('ab')).toThrow(/al menos 3/);
    expect(() => validar_usuario('a'.repeat(15))).toThrow(/más de 14/);
    expect(() => validar_usuario('a b c')).toThrow(/letras, números y guion bajo/);
  });
});

test.describe('validar_clave', () => {
  test('acepta una clave correcta (8-72)', () => {
    expect(validar_clave('Zorro-azul-42')).toBe('Zorro-azul-42');
    expect(validar_clave('x7Kq9mPz')).toBe('x7Kq9mPz');
    expect(validar_clave('a1'.repeat(36))).toHaveLength(72);
  });
  test('rechaza cortas y demasiado largas', () => {
    expect(codigo(() => validar_clave('x7Kq9mP'))).toBe('clave_invalida');
    expect(codigo(() => validar_clave('a1'.repeat(36) + 'b'))).toBe('clave_invalida');
    expect(codigo(() => validar_clave(''))).toBe('clave_invalida');
    expect(codigo(() => validar_clave(undefined))).toBe('clave_invalida');
    expect(codigo(() => validar_clave(12345678))).toBe('clave_invalida');
  });
  test('rechaza claves comunes sin distinguir mayúsculas y repeticiones', () => {
    for (const c of ['12345678', 'password', 'PASSWORD', 'Qwerty123', '11111111', 'aaaaaaaa', 'Contraseña1']) {
      expect(codigo(() => validar_clave(c)), c).toBe('clave_invalida');
    }
  });
  test('rechaza una clave igual al usuario', () => {
    expect(codigo(() => validar_clave('capitan_77', 'Capitan_77'))).toBe('clave_invalida');
    expect(validar_clave('capitan_77', 'otro_usuario')).toBe('capitan_77');
  });
  test('el mensaje de error nunca contiene la clave', () => {
    try {
      validar_clave('qwerty123');
    } catch (e) {
      expect((e as Error).message).not.toContain('qwerty123');
    }
  });
});

test.describe('correo técnico', () => {
  test('usa el dominio dado y el de por defecto', () => {
    expect(correo_tecnico('ana_1', 'jugadores.interno')).toBe('ana_1@jugadores.interno');
    const previo = process.env.AUTH_EMAIL_DOMAIN;
    delete process.env.AUTH_EMAIL_DOMAIN;
    expect(correo_tecnico('ana_1')).toBe('ana_1@jugadores.interno');
    process.env.AUTH_EMAIL_DOMAIN = 'propio.example';
    expect(correo_tecnico('ana_1')).toBe('ana_1@propio.example');
    if (previo === undefined) delete process.env.AUTH_EMAIL_DOMAIN;
    else process.env.AUTH_EMAIL_DOMAIN = previo;
  });
  test('ida y vuelta', () => {
    expect(usuario_de_correo(correo_tecnico('ana_1', 'x.interno'))).toBe('ana_1');
    expect(normalizar_usuario(' ANA ')).toBe('ana');
  });
  test('rechaza claves de más de 72 BYTES aunque tengan pocos caracteres (límite real de bcrypt)', () => {
    expect(() => validar_clave('Aa1!' + '🔒'.repeat(25))).toThrow(/bytes/);
    expect(() => validar_clave('ñ'.repeat(40))).toThrow(/bytes/);
    expect(validar_clave('ñ1'.repeat(24))).toHaveLength(48); // 72 bytes justos
  });
});
