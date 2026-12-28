import { expect, test } from '@playwright/test';
import { clave_sesion, hay_sesion } from '../../src/online/auth/hay_sesion';
import { session_storage_key } from '../../src/online/auth/auth_service';

const con = (valor: string | null) => ({ getItem: () => valor });

test.describe('hay_sesion (portada)', () => {
  test('usa la misma clave que el servicio de autenticación', () => {
    expect(clave_sesion).toBe(session_storage_key);
  });
  test('detecta sesión válida y rechaza vacío, corrupto o incompleto', () => {
    expect(hay_sesion(con(JSON.stringify({ access_token: 'a', refresh_token: 'b', usuario: 'u' })))).toBe(true);
    expect(hay_sesion(con(null))).toBe(false);
    expect(hay_sesion(con('{no es json'))).toBe(false);
    expect(hay_sesion(con(JSON.stringify({ access_token: 'a' })))).toBe(false);
    expect(hay_sesion(null)).toBe(false);
  });
});
