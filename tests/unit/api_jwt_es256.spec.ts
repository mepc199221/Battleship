import { createHmac, generateKeyPairSync, sign } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { verificar_jwt_async, type JsonWebKey } from '../../api/_lib/auth';
import { ApiError } from '../../api/_lib/errores';

/** Supabase firma hoy con ES256 (claves asimétricas): el servidor debe verificar contra el JWKS del proyecto. */
const ahora = 1_800_000_000;
const usuario = '0b1f6c1e-6c9e-4f43-9a55-3f1b2f5d7a10';
const emisor = 'https://proyecto.supabase.co/auth/v1';
const b64 = (o: unknown) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');

function par(kid: string) {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = { ...(publicKey.export({ format: 'jwk' }) as JsonWebKey), kid, alg: 'ES256', use: 'sig' };
  return { privateKey, jwk };
}
const clave_a = par('clave-a');
const clave_b = par('clave-b');

function firmar_es256(carga: Record<string, unknown>, opciones: { kid?: string; privada?: typeof clave_a.privateKey; alg?: string } = {}): string {
  const cabecera = b64({ alg: opciones.alg ?? 'ES256', kid: opciones.kid ?? 'clave-a', typ: 'JWT' });
  const cuerpo = b64(carga);
  const firma = sign('sha256', Buffer.from(`${cabecera}.${cuerpo}`), { key: opciones.privada ?? clave_a.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return `${cabecera}.${cuerpo}.${firma}`;
}
const valida = { sub: usuario, role: 'authenticated', iss: emisor, exp: ahora + 3600 };
let recargas = 0;
const jwks = async (forzar: boolean) => {
  if (forzar) recargas++;
  return [clave_a.jwk];
};
const verificar = (token: string, extra: Partial<Parameters<typeof verificar_jwt_async>[1]> = {}) => verificar_jwt_async(`Bearer ${token}`, { jwks, ahora, ...extra });
const codigo = async (promesa: Promise<unknown>) => {
  try {
    await promesa;
  } catch (e) {
    if (e instanceof ApiError) return `${e.code}: ${e.message}`;
    throw e;
  }
  return 'sin_error';
};

test.describe('verificación JWT ES256 (JWKS)', () => {
  test.beforeEach(() => {
    process.env.SUPABASE_URL = 'https://proyecto.supabase.co';
    recargas = 0;
  });

  test('acepta un token ES256 firmado con la clave del proyecto y devuelve el id', async () => {
    expect((await verificar(firmar_es256(valida))).user_id).toBe(usuario);
  });

  test('rechaza firma de otra clave, token manipulado y kid desconocido (con una sola recarga)', async () => {
    expect(await codigo(verificar(firmar_es256(valida, { privada: clave_b.privateKey })))).toContain('invalid_token');
    const t = firmar_es256(valida).split('.');
    const manipulado = `${t[0]}.${b64({ ...valida, sub: 'otro-usuario' })}.${t[2]}`;
    expect(await codigo(verificar(manipulado))).toContain('invalid_token');
    expect(await codigo(verificar(firmar_es256(valida, { kid: 'desconocida', privada: clave_b.privateKey })))).toContain('invalid_token');
    expect(recargas).toBe(1);
  });

  test('rechaza alg none, algoritmos no admitidos y ES256 sin kid', async () => {
    const sin_firma = `${b64({ alg: 'none', typ: 'JWT' })}.${b64(valida)}.`;
    expect(await codigo(verificar(sin_firma))).toContain('invalid_token');
    expect(await codigo(verificar(firmar_es256(valida, { alg: 'RS256' })))).toContain('Algoritmo');
    const sin_kid = `${b64({ alg: 'ES256', typ: 'JWT' })}.${b64(valida)}.${Buffer.alloc(64).toString('base64url')}`;
    expect(await codigo(verificar(sin_kid))).toContain('invalid_token');
  });

  test('confusión de algoritmo: un HS256 firmado con la clave pública no vale', async () => {
    const cab = b64({ alg: 'HS256', typ: 'JWT' });
    const cuerpo = b64(valida);
    const firma = createHmac('sha256', JSON.stringify(clave_a.jwk)).update(`${cab}.${cuerpo}`).digest('base64url');
    expect(await codigo(verificar(`${cab}.${cuerpo}.${firma}`, { secreto: 'secreto-real-del-servidor' }))).toContain('invalid_token');
  });

  test('valida caducidad, rol, sujeto y emisor', async () => {
    expect(await codigo(verificar(firmar_es256({ ...valida, exp: ahora - 1 })))).toContain('caducado');
    expect(await codigo(verificar(firmar_es256({ ...valida, role: 'anon' })))).toContain('usuario');
    expect(await codigo(verificar(firmar_es256({ ...valida, sub: '' })))).toContain('identifica');
    expect(await codigo(verificar(firmar_es256({ ...valida, iss: 'https://otro.supabase.co/auth/v1' })))).toContain('no lo emitió');
  });

  test('sigue aceptando HS256 con el secreto compartido (proyectos antiguos)', async () => {
    const cab = b64({ alg: 'HS256', typ: 'JWT' });
    const cuerpo = b64(valida);
    const firma = createHmac('sha256', 's3creto').update(`${cab}.${cuerpo}`).digest('base64url');
    expect((await verificar(`${cab}.${cuerpo}.${firma}`, { secreto: 's3creto' })).user_id).toBe(usuario);
  });
});
