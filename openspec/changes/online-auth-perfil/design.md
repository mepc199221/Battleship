## Contexto

Depende de `online-fundacion` (cliente de Supabase, utilidades de `api/`, migración `0001`, Sentry). Contrato en `docs/online/CONTRATOS.md` (`profiles`, rutas `api/auth/*`). Segunda etapa: `online-vinculo-gmail`.

## Decisiones

- **Supabase exige correo o teléfono:** el usuario se guarda en `profiles.nickname` y la cuenta interna usa el correo técnico `<usuario>@<AUTH_EMAIL_DOMAIN>` (por defecto `jugadores.interno`). El cliente nunca arma ni ve ese correo: solo envía `usuario` y `clave` a las funciones del servidor. Si el prototipo (tarea 1.1) demuestra que Supabase rechaza el dominio, `AUTH_EMAIL_DOMAIN` apunta a un dominio propio y no cambia nada más.
- **Usuario:** se normaliza a minúsculas; patrón `^[a-z0-9_]{3,14}$`; único por `lower(nickname)` (índice) y por el correo técnico.
- **Clave:** mínimo 8 caracteres, máximo 72 y rechazo de una lista embebida de claves comunes y de claves iguales al usuario. Supabase guarda solo el hash.
- **Registro (`POST /api/auth/register`):** valida usuario y clave, verifica el token de Turnstile en el servidor (`TURNSTILE_SECRET_KEY`), aplica el límite de registros por IP, crea la cuenta con `auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { usuario } })` y devuelve la sesión iniciada. El trigger crea el perfil con `nickname = usuario`.
- **Registro directo cerrado:** en Supabase se desactiva el alta pública (`enable_signup = false`) para que nadie salte Turnstile y los límites llamando a `supabase.auth.signUp` con la clave anónima. Esto también impide que un inicio con Google cree una cuenta duplicada en la segunda etapa.
- **Acceso (`POST /api/auth/login`):** traduce usuario → correo técnico, llama a `signInWithPassword` con la clave anónima en el servidor y devuelve `access_token` y `refresh_token`; el cliente los fija con `supabase.auth.setSession` y Supabase renueva la sesión. Error único `credenciales_invalidas` para usuario inexistente y clave incorrecta; para igualar tiempos, si el usuario no existe se hace igualmente un intento de acceso ficticio.
- **Límite de intentos:** tabla `auth_attempts(key, kind, failed, locked_until, updated_at)` solo accesible con la clave de servicio. Claves `u:<usuario>` e `ip:<sha256(IP + AUTH_IP_SALT)>`. Tras 3 fallos seguidos la espera crece 2^n segundos hasta un máximo de 15 min; un acceso correcto reinicia el contador del usuario. Respuesta `429` con `reintentar_en` (segundos). Registro: máximo 5 cuentas por hora por IP.
- **Cambiar clave (`POST /api/auth/change-password`):** exige `clave_actual` (se valida con un acceso), cambia con `auth.admin.updateUserById` y cierra las demás sesiones con `auth.admin.signOut(jwt, 'others')`.
- **Cerrar sesión en todos los dispositivos (`POST /api/auth/logout-all`):** `auth.admin.signOut(jwt, 'global')`. El cierre simple usa `supabase.auth.signOut({ scope: 'local' })` en el cliente.
- **Borrado (`DELETE /api/account`):** autenticado por JWT; exige `clave_actual` y la confirmación escrita del usuario; usa `auth.admin.deleteUser(user_id)` con cascada.
- **Tabla `profiles`** (migración `0002`): `id uuid pk references auth.users on delete cascade`, `nickname text not null` con `check` del patrón, índice único `lower(nickname)`, `friend_code text unique not null`, `general_seed text not null`, `created_at`, `last_seen_at`. El apodo es el usuario y no cambia en el MVP.
- **Alta automática:** trigger `after insert on auth.users` que crea el perfil con `nickname` desde `raw_user_meta_data->>'usuario'`, `friend_code` aleatorio (8 caracteres sin ambiguos, reintento ante colisión) y `general_seed` aleatoria.
- **RLS:** `select` de `authenticated` solo mediante la vista `public_profiles` (`id, nickname, friend_code, general_seed`); `update` solo de `general_seed` y solo si `id = auth.uid()`; sin `insert` ni `delete` desde el cliente. El correo técnico vive solo en `auth.users`.
- **Cliente:** hook `use_session` (cargando, anónimo, listo), `LoginPage` con pestañas «Entrar» y «Crear cuenta» y el widget de Turnstile solo en el registro, `ProfilePage`. Las pantallas online se renderizan solo si hay cliente de Supabase y sesión; el aviso «sin Gmail vinculado no podrás recuperar tu clave» se muestra en el registro y en el perfil.
- **Sentry y registros:** `setUser({ id })`; `beforeSend` elimina los campos `clave`, `password`, `clave_actual`, `clave_nueva` y el token de Turnstile de cuerpos y breadcrumbs.

## Riesgos

- Supabase puede rechazar el dominio técnico: mitigado por el prototipo del día 1 y `AUTH_EMAIL_DOMAIN`.
- Sin correo real, una clave olvidada no se recupera: aviso visible y segunda etapa con Gmail.
- Fuerza bruta distribuida entre muchas IP: el límite por usuario sigue actuando; Turnstile frena la creación masiva.
- Cloudflare Turnstile es una dependencia externa; si cae, el registro se bloquea (el acceso no).
- Borrado en cascada incompleto si futuras tablas olvidan `on delete cascade`: prueba que lo verifica.

## Plan de migración

Migraciones `0002_profiles.sql` y `0003_auth_attempts.sql` aplicadas primero en QA; sin datos previos que migrar.
