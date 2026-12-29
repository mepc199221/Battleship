import { ApiError } from './errores.js';
import { ConEstado, crear_handler, type peticion_api } from './handler.js';
import {
  almacen_intentos,
  anotar_registro,
  clave_ip,
  clave_registro,
  clave_usuario,
  exigir_cupo_registro,
  exigir_sin_bloqueo,
  hash_ip,
  politica_ip,
  politica_usuario,
  registrar_fallo,
  reiniciar,
} from './limite_intentos.js';
import {
  correo_tecnico,
  normalizar_usuario,
  usuario_de_correo,
  usuario_tiene_formato,
  validar_clave,
  validar_usuario,
} from './auth_usuario.js';

export interface tokens_sesion {
  access_token: string;
  refresh_token: string;
}

/** Operaciones de Supabase Auth que necesita el servidor. En producción las implementa `auth_supabase.ts`; en pruebas, un doble. */
export interface cliente_auth {
  /** `signInWithPassword` con la clave anónima. `null` si las credenciales no valen. */
  iniciar_sesion(correo: string, clave: string): Promise<tokens_sesion | null>;
  /** `admin.createUser`. Devuelve `'duplicado'` si el correo ya existe. Otros fallos lanzan. */
  crear_usuario(correo: string, clave: string, usuario: string): Promise<{ user_id: string } | 'duplicado'>;
  /** Correo técnico del usuario (nunca se registra ni se devuelve). */
  correo_de(user_id: string): Promise<string | null>;
  actualizar_clave(user_id: string, clave: string): Promise<void>;
  /** `admin.signOut(jwt, alcance)`. */
  cerrar_sesiones(jwt: string, alcance: 'others' | 'global'): Promise<void>;
  borrar_usuario(user_id: string): Promise<void>;
  /** `auth.refreshSession` con el refresh token. `null` si no vale (caducado, revocado o inventado). Supabase lo rota. */
  renovar_sesion(refresh_token: string): Promise<tokens_sesion | null>;
}

export interface dependencias_auth {
  auth: cliente_auth;
  almacen: almacen_intentos;
  /** Verifica el token de Turnstile; lanza `antibot_invalido` si no vale. */
  verificar_antibot(token: unknown, ip: string): Promise<void>;
  /** ms Unix. */
  ahora(): number;
  /** Sal para hashear la IP (`AUTH_IP_SALT`). */
  sal_ip: string;
  /** Dominio del correo técnico (`AUTH_EMAIL_DOMAIN`). */
  dominio: string;
}

const mensaje_credenciales = 'Usuario o clave incorrectos';

function error_credenciales(): ApiError {
  return new ApiError('credenciales_invalidas', mensaje_credenciales);
}

function cuerpo_objeto(body: unknown): Record<string, unknown> {
  let valor = body;
  if (typeof valor === 'string') {
    try {
      valor = JSON.parse(valor);
    } catch {
      valor = null;
    }
  }
  if (valor === null || typeof valor !== 'object' || Array.isArray(valor)) {
    throw new ApiError('invalid_request', 'El cuerpo de la petición debe ser un objeto JSON.');
  }
  return valor as Record<string, unknown>;
}

function texto_obligatorio(campo: unknown, nombre: string, largo_max = 200): string {
  if (typeof campo !== 'string' || !campo || campo.length > largo_max) {
    throw new ApiError('invalid_request', `Falta o no es válido el campo ${nombre}.`);
  }
  return campo;
}

export function obtener_ip(req: peticion_api): string {
  const una = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const reenviada = una(req.headers['x-forwarded-for'])?.split(',')[0]?.trim();
  return reenviada || una(req.headers['x-real-ip'])?.trim() || 'desconocida';
}

function token_de(req: peticion_api): string {
  const cabecera = req.headers.authorization;
  const valor = Array.isArray(cabecera) ? cabecera[0] : cabecera;
  return (valor ?? '').replace(/^Bearer\s+/i, '').trim();
}

/** Fabrica los cinco endpoints sobre dependencias inyectables. */
export function crear_handlers_auth(dependencias: () => dependencias_auth) {
  /** Verifica la clave actual de una cuenta ya autenticada; cuenta como fallo si es incorrecta. */
  async function exigir_clave_actual(d: dependencias_auth, user_id: string, req: peticion_api, clave: string) {
    const correo = await d.auth.correo_de(user_id);
    if (!correo) throw new ApiError('unauthenticated', 'La cuenta ya no existe.');
    const usuario = usuario_de_correo(correo);
    const k_usuario = clave_usuario(usuario);
    const k_ip = clave_ip(obtener_ip(req), d.sal_ip);
    await exigir_sin_bloqueo(d.almacen, [k_usuario, k_ip], d.ahora());
    return {
      usuario,
      async verificar() {
        const sesion = await d.auth.iniciar_sesion(correo, clave);
        if (!sesion) {
          await registrar_fallo(d.almacen, k_usuario, 'user', politica_usuario, d.ahora());
          await registrar_fallo(d.almacen, k_ip, 'ip', politica_ip, d.ahora());
          throw error_credenciales();
        }
        await reiniciar(d.almacen, k_usuario, 'user', d.ahora());
      },
    };
  }

  const register = crear_handler({
    metodos: ['POST'],
    autenticar: false,
    async ejecutar(ctx) {
      const d = dependencias();
      const cuerpo = cuerpo_objeto(ctx.body);
      const ip = obtener_ip(ctx.req);
      const usuario = validar_usuario(cuerpo.usuario);
      const clave = validar_clave(cuerpo.clave, usuario);
      const k_registro = clave_registro(ip, d.sal_ip);
      await exigir_cupo_registro(d.almacen, k_registro, d.ahora());
      await d.verificar_antibot(cuerpo.turnstile_token, ip);

      const correo = correo_tecnico(usuario, d.dominio);
      const creado = await d.auth.crear_usuario(correo, clave, usuario);
      if (creado === 'duplicado') throw new ApiError('usuario_en_uso', 'Ese usuario ya está en uso');
      await anotar_registro(d.almacen, k_registro, d.ahora());

      const sesion = await d.auth.iniciar_sesion(correo, clave);
      if (!sesion) throw new ApiError('internal_error', 'La cuenta se creó, pero no se pudo iniciar la sesión. Entra con tu usuario y clave.');
      return new ConEstado(201, { access_token: sesion.access_token, refresh_token: sesion.refresh_token });
    },
  });

  const login = crear_handler({
    metodos: ['POST'],
    autenticar: false,
    async ejecutar(ctx) {
      const d = dependencias();
      const cuerpo = cuerpo_objeto(ctx.body);
      const entrada_usuario = texto_obligatorio(cuerpo.usuario, 'usuario', 100);
      const clave = texto_obligatorio(cuerpo.clave, 'clave', 1000);
      const usuario = normalizar_usuario(entrada_usuario);
      const valido = usuario_tiene_formato(usuario);
      const k_ip = clave_ip(obtener_ip(ctx.req), d.sal_ip);
      // Solo se llevan contadores de usuarios con formato válido: así no crece la tabla con texto arbitrario.
      const k_usuario = valido ? clave_usuario(usuario) : null;
      await exigir_sin_bloqueo(d.almacen, k_usuario ? [k_usuario, k_ip] : [k_ip], d.ahora());

      // Si el usuario no existe se hace igualmente el intento (contra un correo ficticio): mismo trabajo y misma respuesta.
      const correo = valido ? correo_tecnico(usuario, d.dominio) : correo_tecnico('acceso.ficticio', d.dominio);
      const sesion = await d.auth.iniciar_sesion(correo, clave);
      if (!sesion || !valido) {
        if (k_usuario) await registrar_fallo(d.almacen, k_usuario, 'user', politica_usuario, d.ahora());
        await registrar_fallo(d.almacen, k_ip, 'ip', politica_ip, d.ahora());
        throw error_credenciales();
      }
      if (k_usuario) await reiniciar(d.almacen, k_usuario, 'user', d.ahora());
      return { access_token: sesion.access_token, refresh_token: sesion.refresh_token };
    },
  });

  const change_password = crear_handler({
    metodos: ['POST'],
    async ejecutar(ctx) {
      const d = dependencias();
      const cuerpo = cuerpo_objeto(ctx.body);
      const actual = texto_obligatorio(cuerpo.clave_actual, 'clave_actual', 1000);
      const comprobacion = await exigir_clave_actual(d, ctx.user_id, ctx.req, actual);
      const nueva = validar_clave(cuerpo.clave_nueva, comprobacion.usuario);
      if (nueva === actual) throw new ApiError('clave_invalida', 'La clave nueva debe ser distinta de la actual.');
      await comprobacion.verificar();
      await d.auth.actualizar_clave(ctx.user_id, nueva);
      // Supabase revoca TODAS las sesiones al cambiar la clave (también esta): cerrar «las otras» fallaría con
      // session_not_found. Se abre una sesión nueva con la clave nueva y se devuelve, para no echar a la persona.
      const sesion = await d.auth.iniciar_sesion(correo_tecnico(comprobacion.usuario, d.dominio), nueva);
      return sesion ? { ok: true, access_token: sesion.access_token, refresh_token: sesion.refresh_token } : { ok: true };
    },
  });

  const logout_all = crear_handler({
    metodos: ['POST'],
    async ejecutar(ctx) {
      await dependencias().auth.cerrar_sesiones(token_de(ctx.req), 'global');
      return { ok: true };
    },
  });

  const delete_account = crear_handler({
    metodos: ['DELETE'],
    async ejecutar(ctx) {
      const d = dependencias();
      const cuerpo = cuerpo_objeto(ctx.body); // el id del usuario sale solo del JWT; jamás del cuerpo
      const confirmacion = texto_obligatorio(cuerpo.usuario, 'usuario', 100);
      const actual = texto_obligatorio(cuerpo.clave_actual, 'clave_actual', 1000);
      const comprobacion = await exigir_clave_actual(d, ctx.user_id, ctx.req, actual);
      if (normalizar_usuario(confirmacion) !== comprobacion.usuario) {
        throw new ApiError('confirmacion_invalida', 'Escribe tu usuario exacto para confirmar el borrado.');
      }
      await comprobacion.verificar();
      await d.auth.borrar_usuario(ctx.user_id);
      return { ok: true };
    },
  });

  /**
   * Renueva la sesión con el refresh token (cuerpo JSON; nunca URL ni cabeceras). Pública: no exige JWT (el access token ya caducó).
   * Una sola respuesta de fallo (`sesion_invalida`, 401) sin distinguir causas; el token no se registra ni se reporta.
   */
  const refresh = crear_handler({
    metodos: ['POST'],
    autenticar: false,
    async ejecutar(ctx) {
      const d = dependencias();
      const cuerpo = cuerpo_objeto(ctx.body);
      const token = cuerpo.refresh_token;
      // Tamaño y tipo estrictos: los refresh tokens de Supabase son cortos (decenas de caracteres) y sin espacios.
      if (typeof token !== 'string' || token.length < 8 || token.length > 512 || /\s/.test(token)) throw new ApiError('invalid_request', 'Falta o no es válido el campo refresh_token.');
      const k_ip = `ref:${hash_ip(obtener_ip(ctx.req), d.sal_ip)}`;
      await exigir_sin_bloqueo(d.almacen, [k_ip], d.ahora());
      let sesion: tokens_sesion | null = null;
      try {
        sesion = await d.auth.renovar_sesion(token);
      } catch {
        sesion = null; // cualquier fallo del proveedor se trata igual y sin propagar el error original (podría citar el token)
      }
      if (!sesion) {
        await registrar_fallo(d.almacen, k_ip, 'ip', politica_ip, d.ahora());
        throw new ApiError('sesion_invalida', 'La sesión caducó. Inicia sesión de nuevo.');
      }
      return { access_token: sesion.access_token, refresh_token: sesion.refresh_token };
    },
  });

  return { register, login, change_password, logout_all, delete_account, refresh };
}
