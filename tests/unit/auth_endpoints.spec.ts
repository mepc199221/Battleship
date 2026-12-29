import { createHmac } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { crear_handlers_auth, type cliente_auth, type dependencias_auth } from '../../api/_lib/auth_servicio';
import { ApiError } from '../../api/_lib/errores';
import { almacen_en_memoria } from '../../api/_lib/limite_intentos';
import type { peticion_api, respuesta_api } from '../../api/_lib/handler';

const secreto_jwt = 'secreto-jwt-solo-de-prueba';
const dominio = 'jugadores.interno';
const sal = 'sal-de-prueba';

function jwt(sub: string): string {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const c = b64({ alg: 'HS256', typ: 'JWT' });
  const p = b64({ sub, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 600 });
  return `${c}.${p}.${createHmac('sha256', secreto_jwt).update(`${c}.${p}`).digest('base64url')}`;
}

interface cuenta {
  id: string;
  clave: string;
}

/** Doble de Supabase Auth: cuentas en memoria y registro de llamadas. */
function crear_doble(latencia_ms = 0) {
  const cuentas = new Map<string, cuenta>(); // correo → cuenta
  const llamadas: string[] = [];
  const revocados = new Set<string>();
  let n = 0;
  const dormir = () => (latencia_ms ? new Promise((r) => setTimeout(r, latencia_ms)) : Promise.resolve());
  const auth: cliente_auth = {
    async iniciar_sesion(correo, clave) {
      llamadas.push('iniciar_sesion');
      await dormir();
      const c = cuentas.get(correo);
      if (!c || c.clave !== clave) return null;
      return { access_token: `acc-${c.id}-${++n}`, refresh_token: `ref-${c.id}-${n}` };
    },
    async crear_usuario(correo, clave, usuario) {
      llamadas.push(`crear_usuario:${usuario}`);
      await dormir();
      if (cuentas.has(correo)) return 'duplicado';
      const id = `00000000-0000-4000-8000-${String(cuentas.size + 1).padStart(12, '0')}`;
      cuentas.set(correo, { id, clave });
      return { user_id: id };
    },
    async correo_de(user_id) {
      for (const [correo, c] of cuentas) if (c.id === user_id) return correo;
      return null;
    },
    async actualizar_clave(user_id, clave) {
      llamadas.push(`actualizar_clave:${user_id}`);
      for (const c of cuentas.values()) if (c.id === user_id) c.clave = clave;
    },
    async cerrar_sesiones(token, alcance) {
      llamadas.push(`cerrar_sesiones:${alcance}:${token}`);
    },
    async renovar_sesion(refresh) {
      llamadas.push('renovar_sesion');
      const m = /^ref-(.+)-(\d+)$/.exec(refresh);
      if (!m || revocados.has(refresh) || ![...cuentas.values()].some((c) => c.id === m[1])) return null;
      revocados.add(refresh); // Supabase rota: el refresh token anterior deja de valer
      return { access_token: `acc-${m[1]}-r${++n}`, refresh_token: `ref-${m[1]}-${++n}` };
    },
    async borrar_usuario(user_id) {
      llamadas.push(`borrar_usuario:${user_id}`);
      for (const [correo, c] of cuentas) if (c.id === user_id) cuentas.delete(correo);
    },
  };
  return { auth, cuentas, llamadas };
}

function montar(opciones: { latencia_ms?: number; antibot?: (t: unknown) => void } = {}) {
  const doble = crear_doble(opciones.latencia_ms);
  const almacen = almacen_en_memoria();
  const reloj = { t: 1_700_000_000_000 };
  const antibot_llamadas: unknown[] = [];
  const deps: dependencias_auth = {
    auth: doble.auth,
    almacen,
    async verificar_antibot(token) {
      antibot_llamadas.push(token);
      if (opciones.antibot) return opciones.antibot(token);
      if (token !== 'turnstile-ok') throw new ApiError('antibot_invalido', 'No se pudo verificar que eres una persona. Inténtalo de nuevo.');
    },
    ahora: () => reloj.t,
    sal_ip: sal,
    dominio,
  };
  return { ...doble, almacen, reloj, antibot_llamadas, h: crear_handlers_auth(() => deps) };
}

interface salida {
  estado: number;
  cuerpo: any;
  cabeceras: Record<string, string>;
}

async function llamar(
  handler: (req: peticion_api, res: respuesta_api) => Promise<void>,
  req: Partial<peticion_api> & { ip?: string; token?: string },
): Promise<salida> {
  const s: salida = { estado: 0, cuerpo: undefined, cabeceras: {} };
  const res: respuesta_api = {
    status(n) {
      s.estado = n;
      return res;
    },
    json(c) {
      s.cuerpo = c;
    },
    setHeader(n, v) {
      s.cabeceras[n] = v;
    },
  };
  const headers: peticion_api['headers'] = { 'x-forwarded-for': req.ip ?? '198.51.100.7' };
  if (req.token) headers.authorization = `Bearer ${req.token}`;
  await handler({ method: 'POST', headers, body: req.body, query: {} }, res);
  return s;
}

const registro_ok = { usuario: 'Capitan_7', clave: 'Zorro-azul-42', turnstile_token: 'turnstile-ok' };

test.beforeEach(() => {
  process.env.SUPABASE_JWT_SECRET = secreto_jwt;
  delete process.env.SENTRY_DSN;
});

test.describe('POST /api/auth/register', () => {
  test('registro correcto: crea la cuenta con usuario normalizado, correo técnico y devuelve la sesión', async () => {
    const m = montar();
    const r = await llamar(m.h.register, { body: registro_ok });
    expect(r.estado).toBe(201);
    expect(Object.keys(r.cuerpo).sort()).toEqual(['access_token', 'refresh_token']);
    expect([...m.cuentas.keys()]).toEqual(['capitan_7@jugadores.interno']);
    expect(m.llamadas).toContain('crear_usuario:capitan_7');
    expect(JSON.stringify(r.cuerpo)).not.toContain('Zorro-azul-42');
    expect(JSON.stringify(r.cuerpo)).not.toContain('jugadores.interno');
  });

  test('usuario duplicado aunque difiera en mayúsculas → 409 «Ese usuario ya está en uso» y no se crea nada más', async () => {
    const m = montar();
    await llamar(m.h.register, { body: registro_ok });
    const r = await llamar(m.h.register, { body: { ...registro_ok, usuario: 'CAPITAN_7', clave: 'Otra-clave-99' } });
    expect(r.estado).toBe(409);
    expect(r.cuerpo).toEqual({ error: { code: 'usuario_en_uso', message: 'Ese usuario ya está en uso' } });
    expect(m.cuentas.size).toBe(1);
  });

  test('usuario o clave inválidos → 400 con la regla, sin crear ni consultar a Turnstile', async () => {
    const m = montar();
    for (const [cambio, codigo] of [
      [{ usuario: 'ab' }, 'usuario_invalido'],
      [{ usuario: 'con espacio' }, 'usuario_invalido'],
      [{ clave: 'corta' }, 'clave_invalida'],
      [{ clave: '12345678' }, 'clave_invalida'],
      [{ clave: 'capitan_7' }, 'clave_invalida'],
    ] as const) {
      const r = await llamar(m.h.register, { body: { ...registro_ok, ...cambio } });
      expect(r.estado, JSON.stringify(cambio)).toBe(400);
      expect(r.cuerpo.error.code).toBe(codigo);
    }
    expect(m.cuentas.size).toBe(0);
    expect(m.antibot_llamadas).toHaveLength(0);
  });

  test('sin token de Turnstile o con token inválido → antibot_invalido y no se crea la cuenta', async () => {
    const m = montar();
    for (const token of [undefined, '', 'falso']) {
      const r = await llamar(m.h.register, { body: { usuario: 'ana_1', clave: 'Zorro-azul-42', turnstile_token: token } });
      expect(r.estado).toBe(400);
      expect(r.cuerpo.error.code).toBe('antibot_invalido');
    }
    expect(m.cuentas.size).toBe(0);
  });

  test('límite de 5 registros por hora por IP: el sexto recibe 429 con reintentar_en; otra IP no se ve afectada', async () => {
    const m = montar();
    for (let i = 1; i <= 5; i++) {
      const r = await llamar(m.h.register, { body: { ...registro_ok, usuario: `jugador${i}` } });
      expect(r.estado).toBe(201);
    }
    const r6 = await llamar(m.h.register, { body: { ...registro_ok, usuario: 'jugador6' } });
    expect(r6.estado).toBe(429);
    expect(r6.cuerpo.error.code).toBe('demasiados_intentos');
    expect(r6.cuerpo.error.reintentar_en).toBeGreaterThan(0);
    expect(m.cuentas.size).toBe(5);
    const otra = await llamar(m.h.register, { ip: '203.0.113.9', body: { ...registro_ok, usuario: 'jugador6' } });
    expect(otra.estado).toBe(201);
    m.reloj.t += 3_601_000; // pasa la hora
    const luego = await llamar(m.h.register, { body: { ...registro_ok, usuario: 'jugador7' } });
    expect(luego.estado).toBe(201);
    // la IP nunca queda en claro en el almacén
    expect([...m.almacen.datos.keys()].join('|')).not.toContain('198.51.100.7');
  });

  test('método incorrecto → 405; cuerpo no objeto → 400', async () => {
    const m = montar();
    const s: salida = { estado: 0, cuerpo: undefined, cabeceras: {} };
    const res: respuesta_api = { status: (n) => ((s.estado = n), res), json: (c) => void (s.cuerpo = c), setHeader: () => undefined };
    await m.h.register({ method: 'GET', headers: {} }, res);
    expect(s.estado).toBe(405);
    expect((await llamar(m.h.register, { body: 'no-json' })).estado).toBe(400);
    expect((await llamar(m.h.register, { body: [1] })).estado).toBe(400);
  });
});

async function con_cuenta(m: ReturnType<typeof montar>, usuario = 'ana_1', clave = 'Zorro-azul-42') {
  const r = await llamar(m.h.register, { ip: '10.0.0.1', body: { usuario, clave, turnstile_token: 'turnstile-ok' } });
  expect(r.estado).toBe(201);
  const id = m.cuentas.get(`${usuario}@${dominio}`)!.id;
  return { id, token: jwt(id), clave };
}

test.describe('POST /api/auth/login', () => {
  test('acceso correcto, sin distinguir mayúsculas', async () => {
    const m = montar();
    await con_cuenta(m);
    for (const u of ['ana_1', 'ANA_1', ' Ana_1 ']) {
      const r = await llamar(m.h.login, { body: { usuario: u, clave: 'Zorro-azul-42' } });
      expect(r.estado, u).toBe(200);
      expect(Object.keys(r.cuerpo).sort()).toEqual(['access_token', 'refresh_token']);
    }
  });

  test('usuario inexistente y clave incorrecta dan exactamente la misma respuesta', async () => {
    const m = montar();
    await con_cuenta(m);
    const inexistente = await llamar(m.h.login, { ip: '1.1.1.1', body: { usuario: 'nadie_9', clave: 'Zorro-azul-42' } });
    const mala = await llamar(m.h.login, { ip: '2.2.2.2', body: { usuario: 'ana_1', clave: 'clave-equivocada' } });
    const formato = await llamar(m.h.login, { ip: '3.3.3.3', body: { usuario: 'esto no es un usuario!', clave: 'x' } });
    expect(inexistente.estado).toBe(401);
    expect(inexistente.cuerpo).toEqual({ error: { code: 'credenciales_invalidas', message: 'Usuario o clave incorrectos' } });
    expect(mala.estado).toBe(inexistente.estado);
    expect(mala.cuerpo).toEqual(inexistente.cuerpo);
    expect(formato.estado).toBe(inexistente.estado);
    expect(formato.cuerpo).toEqual(inexistente.cuerpo);
  });

  test('el bloqueo también es idéntico para un usuario inexistente (no permite enumerar)', async () => {
    const m = montar();
    await con_cuenta(m);
    const secuencia = async (usuario: string, ip: string) => {
      const salidas = [];
      for (let i = 0; i < 5; i++) {
        const r = await llamar(m.h.login, { ip, body: { usuario, clave: 'mala-clave-1' } });
        salidas.push([r.estado, r.cuerpo.error.code, r.cuerpo.error.reintentar_en]);
      }
      return salidas;
    };
    expect(await secuencia('nadie_9', '4.4.4.4')).toEqual(await secuencia('ana_1', '5.5.5.5'));
  });

  test('tiempo comparable entre usuario inexistente y clave incorrecta (diferencia < 50 ms con dobles)', async () => {
    const m = montar({ latencia_ms: 25 });
    await con_cuenta(m);
    const medir = async (usuario: string, ip: string) => {
      const t = Date.now();
      await llamar(m.h.login, { ip, body: { usuario, clave: 'mala-clave-1' } });
      return Date.now() - t;
    };
    const a = await medir('nadie_9', '6.6.6.6');
    const b = await medir('ana_1', '7.7.7.7');
    expect(Math.abs(a - b)).toBeLessThan(50);
    // y ambos ejecutan el mismo trabajo: un intento de acceso
    const antes = m.llamadas.length;
    await llamar(m.h.login, { ip: '8.8.8.8', body: { usuario: 'otro_inexistente', clave: 'mala-clave-1' } });
    await llamar(m.h.login, { ip: '9.9.9.9', body: { usuario: 'ana_1', clave: 'mala-clave-1' } });
    expect(m.llamadas.slice(antes)).toEqual(['iniciar_sesion', 'iniciar_sesion']);
  });

  test('3 fallos seguidos bloquean aunque la clave sea correcta; tras la espera entra y el contador se reinicia', async () => {
    const m = montar();
    await con_cuenta(m);
    const mal = { usuario: 'ana_1', clave: 'mala-clave-1' };
    const bien = { usuario: 'ana_1', clave: 'Zorro-azul-42' };
    for (let i = 0; i < 3; i++) expect((await llamar(m.h.login, { body: mal })).estado).toBe(401);
    const bloqueado = await llamar(m.h.login, { body: bien });
    expect(bloqueado.estado).toBe(429);
    expect(bloqueado.cuerpo.error.code).toBe('demasiados_intentos');
    expect(bloqueado.cuerpo.error.reintentar_en).toBe(2);
    // tampoco entra desde otra IP: el bloqueo es por usuario
    expect((await llamar(m.h.login, { ip: '77.7.7.7', body: bien })).estado).toBe(429);
    m.reloj.t += 2000;
    expect((await llamar(m.h.login, { body: bien })).estado).toBe(200);
    expect(m.almacen.datos.get('u:ana_1')?.failed).toBe(0);
    // reiniciado: de nuevo hacen falta 3 fallos para bloquear
    for (let i = 0; i < 2; i++) await llamar(m.h.login, { body: mal });
    expect((await llamar(m.h.login, { body: bien })).estado).toBe(200);
  });

  test('la espera crece con cada nuevo fallo', async () => {
    const m = montar();
    await con_cuenta(m);
    const mal = { usuario: 'ana_1', clave: 'mala-clave-1' };
    const esperas: number[] = [];
    for (let ronda = 0; ronda < 4; ronda++) {
      let r = await llamar(m.h.login, { body: mal });
      while (r.estado === 401) r = await llamar(m.h.login, { body: mal });
      esperas.push(r.cuerpo.error.reintentar_en);
      m.reloj.t += r.cuerpo.error.reintentar_en * 1000;
      expect((await llamar(m.h.login, { body: mal })).estado).toBe(401); // falla tras la espera → bloqueo mayor
    }
    expect(esperas).toEqual([2, 4, 8, 16]);
  });

  test('cuerpo incompleto → 400 sin tocar los contadores', async () => {
    const m = montar();
    expect((await llamar(m.h.login, { body: { usuario: 'ana_1' } })).estado).toBe(400);
    expect((await llamar(m.h.login, { body: { clave: 'x' } })).estado).toBe(400);
    expect(m.almacen.datos.size).toBe(0);
  });
});

test.describe('POST /api/auth/change-password', () => {
  test('cambio correcto: actualiza la clave y devuelve una sesión nueva (Supabase revoca todas las anteriores)', async () => {
    const m = montar();
    const { id, token } = await con_cuenta(m);
    const r = await llamar(m.h.change_password, { token, body: { clave_actual: 'Zorro-azul-42', clave_nueva: 'Nueva-clave-77' } });
    expect(r.estado).toBe(200);
    expect(m.llamadas).toContain(`actualizar_clave:${id}`);
    expect(m.llamadas.some((l) => l.startsWith('cerrar_sesiones'))).toBe(false);
    expect(r.cuerpo.access_token).toEqual(expect.any(String));
    expect(r.cuerpo.refresh_token).toEqual(expect.any(String));
    expect(m.cuentas.get('ana_1@jugadores.interno')!.clave).toBe('Nueva-clave-77');
  });

  test('clave actual incorrecta: 401 idéntico, nada cambia y cuenta como fallo', async () => {
    const m = montar();
    const { token } = await con_cuenta(m);
    const r = await llamar(m.h.change_password, { token, body: { clave_actual: 'mala-clave-1', clave_nueva: 'Nueva-clave-77' } });
    expect(r.estado).toBe(401);
    expect(r.cuerpo.error).toEqual({ code: 'credenciales_invalidas', message: 'Usuario o clave incorrectos' });
    expect(m.llamadas.some((l) => l.startsWith('actualizar_clave'))).toBe(false);
    expect(m.cuentas.get('ana_1@jugadores.interno')!.clave).toBe('Zorro-azul-42');
    expect(m.almacen.datos.get('u:ana_1')?.failed).toBe(1);
  });

  test('3 fallos al cambiar la clave bloquean el cambio aunque luego la clave sea correcta', async () => {
    const m = montar();
    const { token } = await con_cuenta(m);
    for (let i = 0; i < 3; i++) await llamar(m.h.change_password, { token, body: { clave_actual: 'mala-clave-1', clave_nueva: 'Nueva-clave-77' } });
    const r = await llamar(m.h.change_password, { token, body: { clave_actual: 'Zorro-azul-42', clave_nueva: 'Nueva-clave-77' } });
    expect(r.estado).toBe(429);
    expect(m.cuentas.get('ana_1@jugadores.interno')!.clave).toBe('Zorro-azul-42');
  });

  test('clave nueva débil, igual a la actual o sin token → rechazo y nada cambia', async () => {
    const m = montar();
    const { token } = await con_cuenta(m);
    expect((await llamar(m.h.change_password, { token, body: { clave_actual: 'Zorro-azul-42', clave_nueva: '12345678' } })).cuerpo.error.code).toBe('clave_invalida');
    expect((await llamar(m.h.change_password, { token, body: { clave_actual: 'Zorro-azul-42', clave_nueva: 'Zorro-azul-42' } })).cuerpo.error.code).toBe('clave_invalida');
    expect((await llamar(m.h.change_password, { token, body: { clave_actual: 'Zorro-azul-42', clave_nueva: 'ana_1' } })).cuerpo.error.code).toBe('clave_invalida');
    expect((await llamar(m.h.change_password, { body: { clave_actual: 'Zorro-azul-42', clave_nueva: 'Nueva-clave-77' } })).estado).toBe(401);
    expect(m.llamadas.some((l) => l.startsWith('actualizar_clave'))).toBe(false);
  });
});

test.describe('POST /api/auth/logout-all', () => {
  test('cierra todas las sesiones con el JWT del propio usuario', async () => {
    const m = montar();
    const { token } = await con_cuenta(m);
    const r = await llamar(m.h.logout_all, { token });
    expect(r.estado).toBe(200);
    expect(m.llamadas).toContain(`cerrar_sesiones:global:${token}`);
  });
  test('sin token o con token falso → 401 y no cierra nada', async () => {
    const m = montar();
    expect((await llamar(m.h.logout_all, {})).estado).toBe(401);
    expect((await llamar(m.h.logout_all, { token: 'a.b.c' })).estado).toBe(401);
    expect(m.llamadas.some((l) => l.startsWith('cerrar_sesiones'))).toBe(false);
  });
});

test.describe('DELETE /api/account', () => {
  const del = (h: (req: peticion_api, res: respuesta_api) => Promise<void>, req: Parameters<typeof llamar>[1]) =>
    llamar(async (rq, rs) => h({ ...rq, method: 'DELETE' }, rs), req);

  test('sin token → 401 y no borra nada', async () => {
    const m = montar();
    await con_cuenta(m);
    const r = await del(m.h.delete_account, { body: { usuario: 'ana_1', clave_actual: 'Zorro-azul-42' } });
    expect(r.estado).toBe(401);
    expect(m.cuentas.size).toBe(1);
  });

  test('borra solo al usuario del token e ignora cualquier id del cuerpo', async () => {
    const m = montar();
    const ana = await con_cuenta(m, 'ana_1');
    const beto = await con_cuenta(m, 'beto_2');
    const r = await del(m.h.delete_account, {
      token: ana.token,
      body: { usuario: 'ana_1', clave_actual: 'Zorro-azul-42', id: beto.id, user_id: beto.id },
    });
    expect(r.estado).toBe(200);
    expect(m.llamadas.filter((l) => l.startsWith('borrar_usuario'))).toEqual([`borrar_usuario:${ana.id}`]);
    expect([...m.cuentas.keys()]).toEqual(['beto_2@jugadores.interno']);
  });

  test('exige la clave actual: incorrecta o ausente → no borra; incorrecta cuenta como fallo', async () => {
    const m = montar();
    const { token } = await con_cuenta(m);
    const mala = await del(m.h.delete_account, { token, body: { usuario: 'ana_1', clave_actual: 'mala-clave-1' } });
    expect(mala.estado).toBe(401);
    expect(mala.cuerpo.error.code).toBe('credenciales_invalidas');
    expect((await del(m.h.delete_account, { token, body: { usuario: 'ana_1' } })).estado).toBe(400);
    expect(m.cuentas.size).toBe(1);
    expect(m.almacen.datos.get('u:ana_1')?.failed).toBe(1);
  });

  test('exige escribir el usuario: otro texto → 400 y no borra', async () => {
    const m = montar();
    const { token } = await con_cuenta(m);
    const r = await del(m.h.delete_account, { token, body: { usuario: 'beto_2', clave_actual: 'Zorro-azul-42' } });
    expect(r.estado).toBe(400);
    expect(r.cuerpo.error.code).toBe('confirmacion_invalida');
    expect((await del(m.h.delete_account, { token, body: { clave_actual: 'Zorro-azul-42' } })).estado).toBe(400);
    expect(m.cuentas.size).toBe(1);
  });

  test('tras borrar, el usuario queda libre para registrarse de nuevo', async () => {
    const m = montar();
    const { token } = await con_cuenta(m);
    expect((await del(m.h.delete_account, { token, body: { usuario: 'Ana_1', clave_actual: 'Zorro-azul-42' } })).estado).toBe(200);
    const otra = await llamar(m.h.register, { ip: '10.0.0.2', body: { usuario: 'ana_1', clave: 'Otra-clave-55', turnstile_token: 'turnstile-ok' } });
    expect(otra.estado).toBe(201);
  });

  test('una cuenta ya borrada con un JWT aún vigente → 401', async () => {
    const m = montar();
    const { token } = await con_cuenta(m);
    await del(m.h.delete_account, { token, body: { usuario: 'ana_1', clave_actual: 'Zorro-azul-42' } });
    const r = await del(m.h.delete_account, { token, body: { usuario: 'ana_1', clave_actual: 'Zorro-azul-42' } });
    expect(r.estado).toBe(401);
  });
});

test.describe('ninguna clave ni correo técnico en respuestas', () => {
  test('recorrido completo: el texto de todas las respuestas no contiene claves ni el correo técnico', async () => {
    const m = montar();
    const textos: string[] = [];
    const nota = (s: salida) => textos.push(JSON.stringify(s.cuerpo) + JSON.stringify(s.cabeceras));
    nota(await llamar(m.h.register, { body: registro_ok }));
    nota(await llamar(m.h.register, { body: { ...registro_ok, clave: '12345678' } }));
    nota(await llamar(m.h.login, { body: { usuario: 'capitan_7', clave: 'Zorro-azul-42' } }));
    nota(await llamar(m.h.login, { body: { usuario: 'capitan_7', clave: 'mala-clave-1' } }));
    const id = m.cuentas.get('capitan_7@jugadores.interno')!.id;
    nota(await llamar(m.h.change_password, { token: jwt(id), body: { clave_actual: 'mala-clave-1', clave_nueva: 'Nueva-clave-77' } }));
    const todo = textos.join('\n');
    for (const secreto of ['mala-clave-1', 'Nueva-clave-77', '12345678', 'turnstile-ok']) expect(todo).not.toContain(secreto);
    expect(todo).not.toContain('@jugadores.interno');
    expect(todo).not.toContain('Zorro-azul-42');
  });
});

test.describe('POST /api/auth/refresh', () => {
  async function sesion_de(m: ReturnType<typeof montar>) {
    await con_cuenta(m);
    const r = await llamar(m.h.login, { body: { usuario: 'ana_1', clave: 'Zorro-azul-42' } });
    expect(r.estado).toBe(200);
    return r.cuerpo as { access_token: string; refresh_token: string };
  }

  test('refresh válido rota los tokens y el anterior deja de valer; no hace falta JWT', async () => {
    const m = montar();
    const s = await sesion_de(m);
    const r = await llamar(m.h.refresh, { body: { refresh_token: s.refresh_token } });
    expect(r.estado).toBe(200);
    expect(Object.keys(r.cuerpo).sort()).toEqual(['access_token', 'refresh_token']);
    expect(r.cuerpo.refresh_token).not.toBe(s.refresh_token);
    const reuso = await llamar(m.h.refresh, { body: { refresh_token: s.refresh_token } });
    expect(reuso.estado).toBe(401);
    const siguiente = await llamar(m.h.refresh, { body: { refresh_token: r.cuerpo.refresh_token } });
    expect(siguiente.estado).toBe(200);
  });

  test('token inválido → 401 sesion_invalida genérico, sin eco del token', async () => {
    const m = montar();
    const r = await llamar(m.h.refresh, { body: { refresh_token: 'ref-inventado-99' } });
    expect(r.estado).toBe(401);
    expect(r.cuerpo).toEqual({ error: { code: 'sesion_invalida', message: 'La sesión caducó. Inicia sesión de nuevo.' } });
    expect(JSON.stringify(r.cuerpo)).not.toContain('inventado');
  });

  test('entrada mal formada → 400 sin llamar al proveedor', async () => {
    const m = montar();
    for (const refresh_token of [undefined, '', 12345, 'corto', 'con espacio dentro', 'x'.repeat(513), { a: 1 }]) {
      const r = await llamar(m.h.refresh, { body: { refresh_token } });
      expect(r.estado, String(refresh_token)).toBe(400);
    }
    expect(m.llamadas).not.toContain('renovar_sesion');
  });

  test('un fallo del proveedor da el mismo 401 y no filtra el token (ni a Sentry ni en la respuesta)', async () => {
    const m = montar();
    m.auth.renovar_sesion = async (t) => {
      throw new Error(`fallo con ${t}`);
    };
    const r = await llamar(m.h.refresh, { body: { refresh_token: 'ref-secreto-12345' } });
    expect(r.estado).toBe(401);
    expect(r.cuerpo.error.code).toBe('sesion_invalida');
    expect(JSON.stringify(r.cuerpo)).not.toContain('secreto');
  });

  test('límite de intentos por IP: tras 10 fallos llega 429 con reintentar_en; otra IP no se ve afectada y la clave del almacén no lleva la IP', async () => {
    const m = montar();
    for (let i = 0; i < 10; i++) expect((await llamar(m.h.refresh, { body: { refresh_token: `ref-falso-${i}0000` } })).estado).toBe(401);
    const bloqueado = await llamar(m.h.refresh, { body: { refresh_token: 'ref-falso-999999' } });
    expect(bloqueado.estado).toBe(429);
    expect(bloqueado.cuerpo.error.reintentar_en).toBeGreaterThan(0);
    const otra = await llamar(m.h.refresh, { ip: '203.0.113.9', body: { refresh_token: 'ref-falso-999999' } });
    expect(otra.estado).toBe(401);
    expect([...m.almacen.datos.keys()].join('|')).not.toContain('198.51.100.7');
  });

  test('solo POST', async () => {
    const m = montar();
    const s: salida = { estado: 0, cuerpo: undefined, cabeceras: {} };
    const res: respuesta_api = { status: (n) => ((s.estado = n), res), json: (c) => void (s.cuerpo = c), setHeader: () => undefined };
    await m.h.refresh({ method: 'GET', headers: {} }, res);
    expect(s.estado).toBe(405);
  });
});
