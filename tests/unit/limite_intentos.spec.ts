import { expect, test } from '@playwright/test';
import { ApiError } from '../../api/_lib/errores';
import {
  almacen_en_memoria,
  anotar_registro,
  clave_ip,
  clave_registro,
  clave_usuario,
  espera_para,
  exigir_cupo_registro,
  exigir_sin_bloqueo,
  hash_ip,
  politica_ip,
  politica_usuario,
  registrar_fallo,
  reiniciar,
} from '../../api/_lib/limite_intentos';

const T0 = 1_700_000_000_000;
const k = clave_usuario('ana_1');

async function espera(f: () => Promise<unknown>): Promise<number | null> {
  try {
    await f();
    return null;
  } catch (e) {
    if (e instanceof ApiError && e.code === 'demasiados_intentos') {
      expect(e.estado).toBe(429);
      return e.reintentar_en ?? -1;
    }
    throw e;
  }
}

test.describe('espera exponencial', () => {
  test('curva 0,0,2,4,8… con tope de 900 s', () => {
    const e = [0, 1, 2, 3, 4, 5, 6, 12, 13, 30].map((n) => espera_para(n, politica_usuario));
    expect(e).toEqual([0, 0, 0, 2, 4, 8, 16, 900, 900, 900]);
  });
});

test.describe('límite por usuario con reloj simulado', () => {
  test('3 fallos seguidos bloquean aunque la clave fuera correcta; la espera crece', async () => {
    const a = almacen_en_memoria();
    let ahora = T0;
    await registrar_fallo(a, k, 'user', politica_usuario, ahora);
    await registrar_fallo(a, k, 'user', politica_usuario, ahora);
    expect(await espera(() => exigir_sin_bloqueo(a, [k], ahora))).toBeNull(); // con 2 aún se puede
    await registrar_fallo(a, k, 'user', politica_usuario, ahora); // 3.º
    expect(await espera(() => exigir_sin_bloqueo(a, [k], ahora))).toBe(2);
    ahora += 1000;
    expect(await espera(() => exigir_sin_bloqueo(a, [k], ahora))).toBe(1);
    ahora += 1000; // pasó la espera
    expect(await espera(() => exigir_sin_bloqueo(a, [k], ahora))).toBeNull();
    await registrar_fallo(a, k, 'user', politica_usuario, ahora); // 4.º
    expect(await espera(() => exigir_sin_bloqueo(a, [k], ahora))).toBe(4);
    ahora += 4000;
    await registrar_fallo(a, k, 'user', politica_usuario, ahora); // 5.º
    expect(await espera(() => exigir_sin_bloqueo(a, [k], ahora))).toBe(8);
  });

  test('la espera nunca supera 15 minutos', async () => {
    const a = almacen_en_memoria();
    let ahora = T0;
    for (let i = 0; i < 20; i++) {
      await registrar_fallo(a, k, 'user', politica_usuario, ahora);
      ahora += 1000 * 900; // siempre dentro de la ventana de olvido de 1 h
    }
    await registrar_fallo(a, k, 'user', politica_usuario, ahora);
    expect(await espera(() => exigir_sin_bloqueo(a, [k], ahora))).toBe(900);
  });

  test('un acceso correcto reinicia el contador', async () => {
    const a = almacen_en_memoria();
    const ahora = T0;
    for (let i = 0; i < 3; i++) await registrar_fallo(a, k, 'user', politica_usuario, ahora);
    await reiniciar(a, k, 'user', ahora + 5000);
    expect(await espera(() => exigir_sin_bloqueo(a, [k], ahora + 5000))).toBeNull();
    expect(a.datos.get(k)?.failed).toBe(0);
    await registrar_fallo(a, k, 'user', politica_usuario, ahora + 6000);
    expect(a.datos.get(k)?.failed).toBe(1);
  });

  test('sin fallos durante la ventana de olvido (1 h) el contador vuelve a empezar', async () => {
    const a = almacen_en_memoria();
    for (let i = 0; i < 3; i++) await registrar_fallo(a, k, 'user', politica_usuario, T0);
    const r = await registrar_fallo(a, k, 'user', politica_usuario, T0 + 61 * 60 * 1000);
    expect(r.failed).toBe(1);
    expect(r.locked_until).toBeNull();
  });

  test('usuarios distintos no se afectan entre sí', async () => {
    const a = almacen_en_memoria();
    for (let i = 0; i < 3; i++) await registrar_fallo(a, k, 'user', politica_usuario, T0);
    expect(await espera(() => exigir_sin_bloqueo(a, [clave_usuario('beto_2')], T0))).toBeNull();
  });

  test('con varias claves manda la espera mayor', async () => {
    const a = almacen_en_memoria();
    for (let i = 0; i < 5; i++) await registrar_fallo(a, k, 'user', politica_usuario, T0); // 8 s
    const ip = clave_ip('9.9.9.9', 'sal');
    for (let i = 0; i < 10; i++) await registrar_fallo(a, ip, 'ip', politica_ip, T0); // 2 s
    expect(await espera(() => exigir_sin_bloqueo(a, [ip, k], T0))).toBe(8);
  });
});

test.describe('IP sin datos personales', () => {
  test('solo se guarda el hash con sal, nunca la IP', async () => {
    const a = almacen_en_memoria();
    const kip = clave_ip('203.0.113.77', 'sal-secreta');
    await registrar_fallo(a, kip, 'ip', politica_ip, T0);
    const claves = [...a.datos.keys()].join('|');
    expect(claves).not.toContain('203.0.113.77');
    expect(kip).toBe(`ip:${hash_ip('203.0.113.77', 'sal-secreta')}`);
    expect(hash_ip('203.0.113.77', 'sal-secreta')).toMatch(/^[0-9a-f]{64}$/);
    expect(hash_ip('203.0.113.77', 'otra-sal')).not.toBe(hash_ip('203.0.113.77', 'sal-secreta'));
    expect(clave_registro('203.0.113.77', 's')).toMatch(/^reg:[0-9a-f]{64}$/);
  });
});

test.describe('registros por IP', () => {
  const kr = clave_registro('1.1.1.1', 'sal');
  test('5 cuentas por hora; la sexta recibe 429 con segundos de espera; la ventana vence', async () => {
    const a = almacen_en_memoria();
    for (let i = 0; i < 5; i++) {
      expect(await espera(() => exigir_cupo_registro(a, kr, T0 + i * 1000))).toBeNull();
      await anotar_registro(a, kr, T0 + i * 1000);
    }
    const w = await espera(() => exigir_cupo_registro(a, kr, T0 + 10_000));
    expect(w).toBe(3590);
    expect(await espera(() => exigir_cupo_registro(a, kr, T0 + 3_600_001))).toBeNull();
    await anotar_registro(a, kr, T0 + 3_600_001);
    expect(a.datos.get(kr)?.failed).toBe(1); // ventana nueva
  });
  test('otra IP tiene su propio cupo', async () => {
    const a = almacen_en_memoria();
    for (let i = 0; i < 5; i++) await anotar_registro(a, kr, T0);
    expect(await espera(() => exigir_cupo_registro(a, clave_registro('2.2.2.2', 'sal'), T0))).toBeNull();
  });
});
