## Contexto

Depende de `online-fundacion` (cliente de Supabase, utilidades de `api/`, migración `0001`). Contrato de datos en `docs/online/CONTRATOS.md` (`profiles`).

## Decisiones

- **Login:** `supabase.auth.signInWithOAuth({ provider: 'google' })` con redirección al origen actual (`/`); la sesión se persiste y renueva con el cliente de Supabase. No se escribe código OAuth propio.
- **Tabla `profiles`** (migración `0002`): `id uuid pk references auth.users on delete cascade`, `nickname text` con `check` de longitud y patrón, índice único sobre `lower(nickname)`, `friend_code text unique not null`, `general_seed text not null`, `created_at`, `last_seen_at`. El apodo es nulo hasta que se elige.
- **Alta automática:** trigger `after insert on auth.users` que crea el perfil con `friend_code` aleatorio (8 caracteres sin ambiguos, reintento ante colisión) y `general_seed` aleatoria.
- **RLS:** `select` para el rol `authenticated` sobre todas las filas, pero solo columnas públicas mediante una vista `public_profiles` (`id, nickname, friend_code, general_seed`); `update` solo si `id = auth.uid()` y sin poder cambiar `id` ni `friend_code`; sin `insert` ni `delete` desde el cliente. La tabla base no expone correo porque el correo vive solo en `auth.users`.
- **Borrado de cuenta:** función `api/cuenta/borrar.ts` autenticada por JWT que usa el cliente admin `auth.admin.deleteUser(user_id)`; las tablas dependientes usan `on delete cascade`.
- **Cliente:** hook `use_session` (estado: cargando, anónimo, sin apodo, listo), `LoginPage` y `ProfilePage`, botón de cuenta en la cabecera. Las pantallas online se renderizan solo si hay cliente de Supabase y sesión.
- **Sentry:** al iniciar sesión se llama `setUser({ id })`; al cerrar, se limpia.
- **Mensajes de error** en español para duplicado, formato y fallo de red.

## Riesgos

- Consentimiento de Google en modo «pruebas»: solo entran usuarios de prueba agregados a mano; documentarlo.
- Colisión de apodos por mayúsculas: resuelta con índice sobre `lower(nickname)`.
- Borrado en cascada incompleto si futuras tablas olvidan `on delete cascade`: se agrega una prueba que lo verifica.

## Plan de migración

Migración `0002_profiles.sql` aplicada primero en QA; sin datos previos que migrar.
