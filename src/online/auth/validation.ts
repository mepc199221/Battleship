/** Validación en cliente de usuario y clave. Refleja las reglas del servidor (specs de online-auth-perfil). */
export const usuario_min = 3;
export const usuario_max = 14;
export const clave_min = 8;
export const clave_max = 72;
/** bcrypt usa solo los primeros 72 bytes (UTF-8): el servidor rechaza lo que los supere. */
const bytes_utf8 = (texto: string) => new TextEncoder().encode(texto).length;

const usuario_pattern = /^[a-z0-9_]+$/;

/** Claves muy comunes que el servidor también rechaza (subconjunto embebido). */
export const common_passwords: readonly string[] = [
  '12345678', '123456789', '1234567890', '87654321', '11111111', '00000000', '12341234', '123123123',
  'password', 'password1', 'password123', 'passw0rd', 'qwertyui', 'qwerty123', 'qwertyuiop', 'asdfghjk',
  'abc12345', 'abcd1234', 'iloveyou', 'letmein1', 'admin123', 'welcome1', 'contrasena', 'contraseña',
  'contrasena1', 'clave123', 'clave1234', 'batallanaval', 'battleship', 'acorazado', 'barcos123', 'futbol123',
];

export function normalize_usuario(raw: string): string {
  return raw.trim().toLowerCase();
}

export type validation_result = { ok: true } | { ok: false; message: string };

export function validate_usuario(raw: string): validation_result {
  const value = raw.trim();
  if (value.length === 0) return { ok: false, message: 'Escribe un usuario.' };
  if (value.length < usuario_min) return { ok: false, message: `El usuario debe tener al menos ${usuario_min} caracteres.` };
  if (value.length > usuario_max) return { ok: false, message: `El usuario puede tener como máximo ${usuario_max} caracteres.` };
  if (!usuario_pattern.test(value.toLowerCase())) {
    return { ok: false, message: 'El usuario solo admite letras sin tildes, números y guion bajo (_), sin espacios.' };
  }
  return { ok: true };
}

export interface password_rule {
  id: 'longitud' | 'no_comun' | 'distinta_usuario';
  label: string;
  ok: boolean;
}

/** Reglas de la clave para el medidor del registro. Con la clave vacía todas salen sin cumplir. */
export function password_rules(clave: string, usuario = ''): password_rule[] {
  const has = clave.length > 0;
  const user = normalize_usuario(usuario);
  return [
    { id: 'longitud', label: `Entre ${clave_min} y ${clave_max} caracteres`, ok: clave.length >= clave_min && bytes_utf8(clave) <= clave_max },
    { id: 'no_comun', label: 'No es una clave común', ok: has && !common_passwords.includes(clave.toLowerCase()) },
    { id: 'distinta_usuario', label: 'Distinta del usuario', ok: has && (user === '' || clave.toLowerCase() !== user) },
  ];
}

export function validate_clave(clave: string, usuario = ''): validation_result {
  if (clave.length === 0) return { ok: false, message: 'Escribe una clave.' };
  if (clave.length < clave_min) return { ok: false, message: `La clave debe tener al menos ${clave_min} caracteres.` };
  if (bytes_utf8(clave) > clave_max) return { ok: false, message: `La clave puede tener como máximo ${clave_max} bytes (los emojis y las tildes ocupan más de uno).` };
  if (common_passwords.includes(clave.toLowerCase())) return { ok: false, message: 'Esa clave es demasiado común. Elige otra.' };
  if (usuario && clave.toLowerCase() === normalize_usuario(usuario)) return { ok: false, message: 'La clave no puede ser igual al usuario.' };
  return { ok: true };
}

/** Puntuación 0-3 para el medidor visual (reglas cumplidas). */
export function password_strength(clave: string, usuario = ''): number {
  return password_rules(clave, usuario).filter((r) => r.ok).length;
}
