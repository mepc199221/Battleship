import { ApiError } from './errores.js';

export const dominio_correo_por_defecto = 'jugadores.interno';
const regex_usuario = /^[a-z0-9_]{3,14}$/;
export const largo_clave_min = 8;
export const largo_clave_max = 72;

/** Normaliza el usuario (recorta espacios y pasa a minúsculas). No valida. */
export function normalizar_usuario(usuario: string): string {
  return usuario.trim().toLowerCase();
}

export function usuario_tiene_formato(usuario: string): boolean {
  return regex_usuario.test(usuario);
}

/** Devuelve el usuario normalizado o lanza `usuario_invalido` indicando la regla incumplida. */
export function validar_usuario(entrada: unknown): string {
  if (typeof entrada !== 'string') throw new ApiError('usuario_invalido', 'El usuario es obligatorio.');
  const usuario = normalizar_usuario(entrada);
  if (usuario.length < 3) throw new ApiError('usuario_invalido', 'El usuario debe tener al menos 3 caracteres.');
  if (usuario.length > 14) throw new ApiError('usuario_invalido', 'El usuario no puede tener más de 14 caracteres.');
  if (!regex_usuario.test(usuario)) {
    throw new ApiError('usuario_invalido', 'El usuario solo admite letras, números y guion bajo, sin espacios.');
  }
  return usuario;
}

// Claves comunes (≥ 8 caracteres, en minúsculas). Lista embebida y acotada: frena lo más probado.
const claves_comunes = new Set([
  '12345678', '123456789', '1234567890', '123123123', '11111111', '00000000', '87654321', '12341234', '12121212',
  '11223344', '11112222', '1q2w3e4r', '1qaz2wsx', 'qwertyui', 'qwerty123', 'qwertyuiop', 'qwerty12', 'asdfghjk',
  'asdfghjkl', 'zxcvbnm1', 'zxcvbnm123', 'password', 'password1', 'password12', 'password123', 'passw0rd', 'p@ssw0rd',
  'p@ssword', 'contrasena', 'contrasena1', 'contrasena123', 'contraseña', 'contraseña1', 'contraseña123', 'iloveyou',
  'iloveyou1', 'letmein1', 'welcome1', 'welcome123', 'admin123', 'administrator', 'abc12345', 'abcd1234', 'abcdefgh',
  'abcdefg1', 'monkey123', 'dragon123', 'football1', 'baseball1', 'superman1', 'princess1', 'sunshine1', 'master123',
  'trustno1', 'changeme', 'changeme1', 'test1234', 'testtest', 'usuario123', 'clave123', 'clave1234', 'miclave123',
  'batallanaval', 'batalla123', 'barcos123', 'hundirlaflota', 'acorazado', 'submarino', 'portaaviones', 'holamundo',
  'hola1234', 'hola12345', 'holahola', 'bienvenido', 'bienvenido1', 'futbol123', 'barcelona', 'realmadrid',
  'america123', 'chivas123', 'colombia1', 'colombia123', 'mexico123', 'argentina', 'argentina1', 'venezuela',
  'peru12345', 'chile1234', 'ecuador123', 'carolina1', 'alejandro', 'alejandro1', 'fernando1', 'santiago1',
  'mariposa', 'mariposa1', 'chocolate', 'chocolate1', 'corazon123', 'te amo123', 'teamo1234', 'teamo12345',
  'asdf1234', 'asdfasdf', 'qazwsxedc', 'zaq12wsx', 'q1w2e3r4', 'q1w2e3r4t5', '1234qwer', 'qwer1234', 'a1b2c3d4',
  '00000001', '12345678a', 'a12345678', '123456abc', 'abc123456', '987654321', '147258369', '741852963', '159753456',
]);

/** Valida la clave o lanza `clave_invalida` con el motivo. Nunca incluye la clave en el mensaje. */
export function validar_clave(clave: unknown, usuario?: string): string {
  if (typeof clave !== 'string' || !clave) throw new ApiError('clave_invalida', 'La clave es obligatoria.');
  if (clave.length < largo_clave_min) throw new ApiError('clave_invalida', `La clave debe tener al menos ${largo_clave_min} caracteres.`);
  if (clave.length > largo_clave_max) throw new ApiError('clave_invalida', `La clave no puede tener más de ${largo_clave_max} caracteres.`);
  // bcrypt solo usa los primeros 72 BYTES: más allá la clave se truncaría en silencio (y con emojis o tildes 72 caracteres pesan más).
  if (new TextEncoder().encode(clave).length > largo_clave_max) {
    throw new ApiError('clave_invalida', `La clave no puede superar ${largo_clave_max} bytes (los emojis y las tildes ocupan más de uno).`);
  }
  const minus = clave.toLowerCase();
  if (claves_comunes.has(minus) || /^(.)\1+$/.test(clave)) {
    throw new ApiError('clave_invalida', 'Esa clave es demasiado común; elige otra.');
  }
  if (usuario && minus === normalizar_usuario(usuario)) {
    throw new ApiError('clave_invalida', 'La clave no puede ser igual al usuario.');
  }
  return clave;
}

/** Correo técnico interno de la cuenta. Nunca se muestra ni se registra. */
export function correo_tecnico(usuario: string, dominio: string = process.env.AUTH_EMAIL_DOMAIN || dominio_correo_por_defecto): string {
  return `${usuario}@${dominio}`;
}

/** Usuario a partir del correo técnico (parte local). */
export function usuario_de_correo(correo: string): string {
  return normalizar_usuario(correo.split('@')[0] ?? '');
}
