import { createHmac } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { verificar_jwt } from '../../api/_lib/auth';
import { ApiError, serializar_error } from '../../api/_lib/errores';

const secreto = 'secreto-de-prueba-generado-en-el-test';
const ahora = 1_800_000_000;
const usuario = '0b1f6c1e-6c9e-4f43-9a55-3f1b2f5d7a10';

const b64 = (o: unknown) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
function firmar(carga: Record<string, unknown>, opciones: { clave?: string; alg?: string } = {}): string {
  const cabecera = b64({ alg: opciones.alg ?? 'HS256', typ: 'JWT' });
  const cuerpo = b64(carga);
  const firma = createHmac('sha256', opciones.clave ?? secreto).update(`${cabecera}.${cuerpo}`).digest('base64url');
  return `${cabecera}.${cuerpo}.${firma}`;
}
const valida = { sub: usuario, role: 'authenticated', exp: ahora + 3600 };
const verificar = (cabecera: string | undefined) => verificar_jwt(cabecera, { secreto, ahora });
const codigo_de = (accion: () => unknown): string => {
  try {
    accion();
  } catch (e) {
    if (e instanceof ApiError) return e.code;
    throw e;
  }
  return 'sin_error';
};

test.describe('errores de la API', () => {
  test('serializa { error: { code, message } } y deduce el estado HTTP', () => {
    const e = new ApiError('method_not_allowed', 'No.');
    expect(serializar_error(e)).toEqual({ error: { code: 'method_not_allowed', message: 'No.' } });
    expect(e.estado).toBe(405);
    expect(new ApiError('unauthenticated', 'x').estado).toBe(401);
    expect(new ApiError('invalid_token', 'x').estado).toBe(401);
    expect(new ApiError('internal_error', 'x').estado).toBe(500);
    expect(new ApiError('config_error', 'x').estado).toBe(500);
    expect(new ApiError('not_your_turn', 'x', 409).estado).toBe(409);
  });
});

test.describe('verificar_jwt', () => {
  test('token válido devuelve el id del usuario', () => {
    expect(verificar(`Bearer ${firmar(valida)}`)).toEqual({ user_id: usuario });
  });
  test('sin cabecera → unauthenticated', () => {
    expect(codigo_de(() => verificar(undefined))).toBe('unauthenticated');
    expect(codigo_de(() => verificar('  '))).toBe('unauthenticated');
  });
  test('esquema incorrecto o token mal formado → invalid_token', () => {
    expect(codigo_de(() => verificar(`Basic ${firmar(valida)}`))).toBe('invalid_token');
    expect(codigo_de(() => verificar('Bearer abc'))).toBe('invalid_token');
    expect(codigo_de(() => verificar('Bearer a.b.c'))).toBe('invalid_token');
    expect(codigo_de(() => verificar('Bearer ###.###.###'))).toBe('invalid_token');
  });
  test('firmado con otra clave → invalid_token', () => {
    expect(codigo_de(() => verificar(`Bearer ${firmar(valida, { clave: 'otra' })}`))).toBe('invalid_token');
  });
  test('alg none u otro algoritmo → invalid_token', () => {
    const sin_firma = `${b64({ alg: 'none', typ: 'JWT' })}.${b64(valida)}.`;
    expect(codigo_de(() => verificar(`Bearer ${sin_firma}`))).toBe('invalid_token');
    expect(codigo_de(() => verificar(`Bearer ${firmar(valida, { alg: 'HS512' })}`))).toBe('invalid_token');
  });
  test('caducado → invalid_token', () => {
    expect(codigo_de(() => verificar(`Bearer ${firmar({ ...valida, exp: ahora - 1 })}`))).toBe('invalid_token');
    expect(codigo_de(() => verificar(`Bearer ${firmar({ sub: usuario, role: 'authenticated' })}`))).toBe('invalid_token');
  });
  test('claves anon/service_role (sin sub o con otro rol) no sirven como usuario', () => {
    expect(codigo_de(() => verificar(`Bearer ${firmar({ role: 'anon', exp: ahora + 60 })}`))).toBe('invalid_token');
    expect(codigo_de(() => verificar(`Bearer ${firmar({ role: 'service_role', exp: ahora + 60 })}`))).toBe('invalid_token');
    expect(codigo_de(() => verificar(`Bearer ${firmar({ role: 'authenticated', exp: ahora + 60 })}`))).toBe('invalid_token');
  });
  test('sin secreto en el servidor → config_error sin exponer valores', () => {
    const previo = process.env.SUPABASE_JWT_SECRET;
    delete process.env.SUPABASE_JWT_SECRET;
    try {
      let mensaje = '';
      try {
        verificar_jwt(`Bearer ${firmar(valida)}`, { ahora });
      } catch (e) {
        expect((e as ApiError).code).toBe('config_error');
        mensaje = (e as ApiError).message;
      }
      expect(mensaje).not.toContain(secreto);
      expect(mensaje).not.toBe('');
    } finally {
      if (previo !== undefined) process.env.SUPABASE_JWT_SECRET = previo;
    }
  });
});
