## Why

Para jugar online, guardar ranking y agregar amigos cada persona necesita una identidad persistente. En el MVP el acceso es por **usuario y clave**: no depende de ninguna cuenta externa ni del consentimiento de Google, que era el mayor riesgo externo del calendario. Más adelante (`online-vinculo-gmail`) cada jugador podrá vincular su Gmail a la misma cuenta.

## What Changes

- Registro y acceso con usuario y clave, resueltos por funciones del servidor (`api/auth/*`) que traducen el usuario a un correo técnico `usuario@jugadores.interno` (o dominio propio si Supabase no acepta ese). El jugador nunca ve ese correo.
- Registro público directo de Supabase desactivado: solo se crean cuentas desde `api/auth/register`, con anti-bots Turnstile y límite de intentos.
- Tabla `profiles` con RLS: apodo (= usuario) único sin distinguir mayúsculas, `friend_code` único y semilla del general.
- Cambio de clave (cierra las demás sesiones), cerrar sesión en este dispositivo o en todos, y borrado de cuenta y de todos sus datos.
- Prototipo del día 1 que verifica que Supabase acepta el dominio técnico y, si no, se usa un dominio propio.
- El juego local (computadora y versus local) sigue funcionando sin cuenta.

## Capabilities

### New Capabilities
- `acceso-usuario-clave`: registro, inicio y cierre de sesión con usuario y clave; límites de intentos, anti-bots, cambio de clave y cierre global.
- `perfil-jugador`: perfil público con apodo (el usuario) y código de amigo, semilla del general y borrado de cuenta.

### Modified Capabilities

## Impact

- Migraciones `0002_profiles.sql` y `0003_auth_attempts.sql`, políticas RLS y trigger de alta de perfil.
- Funciones: `api/auth/register.ts`, `login.ts`, `change-password.ts`, `logout-all.ts` y `api/account.ts` (borrado), con utilidades en `api/_lib/` (validación, Turnstile, límite de intentos).
- Cliente: `src/services/auth.ts`, hook `use_session`, pantallas `LoginPage` y `ProfilePage`, botón de cuenta en la cabecera.
- Dependencias de `online-fundacion` (cliente de Supabase, utilidades de `api/`, Sentry).
- Variables nuevas: `AUTH_EMAIL_DOMAIN`, `TURNSTILE_SECRET_KEY`, `VITE_TURNSTILE_SITE_KEY`, `AUTH_IP_SALT`.
- Requisito externo: cuenta de Cloudflare para Turnstile. **No** se necesita ID de cliente de Google en este cambio.

### Seguridad y privacidad

- Se guardan: el usuario (público), la clave solo como hash gestionado por Supabase Auth, el correo técnico (en `auth.users`, nunca en `profiles` ni visible) y la semilla del general.
- La clave nunca se registra ni llega a Sentry; tampoco el token de Turnstile. Las IP se guardan solo como hash con sal.
- Respuestas idénticas para «usuario inexistente» y «clave incorrecta» para no revelar qué usuarios existen.
- Sin correo real asociado, una clave olvidada no se puede recuperar hasta vincular Gmail (`online-vinculo-gmail`); la interfaz lo avisa.
- RLS: cualquiera autenticado puede leer `nickname`, `friend_code` y `general_seed` de otros perfiles; solo el propietario modifica el suyo; nadie inserta perfiles ajenos.
- El borrado elimina `auth.users` y, por cascada, perfil, amistades y mensajes del usuario.

### Fuera de alcance

- Inicio de sesión con Google y vinculación de Gmail (cambio `online-vinculo-gmail`).
- Recuperación de clave por correo y verificación de correo.
- Cambiar el usuario después de creado la cuenta.
- Otros proveedores (Apple, Facebook), fotos de perfil, verificación de edad y recuperación de cuentas eliminadas.
