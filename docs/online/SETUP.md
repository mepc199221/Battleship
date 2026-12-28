# Puesta en marcha del modo online (cuentas, entornos y migraciones)

Pasos manuales del dueño del proyecto. Nada de esto se hace desde el código ni se guarda en el repositorio: los valores van solo en los paneles de Vercel, Supabase, Sentry y en GitHub Secrets. La lista completa de variables está en `.env.example` (`npm run env:check` la valida).

## Mapeo de ramas y entornos

| Rama | Vercel | Supabase | `VITE_APP_ENV` |
|---|---|---|---|
| `main` | Production | proyecto `production` | `production` |
| `main-online` | Preview con dominio estable de rama | proyecto `qa` | `qa` |
| `online/<tema>` (PR) | Preview | proyecto `qa` | `qa` |

## 1. Supabase (dos proyectos)

1. En supabase.com crea el proyecto `batalla-naval-qa` y otro `batalla-naval-production` (región cercana a tus jugadores; guarda la contraseña de la base de cada uno en un gestor de contraseñas).
2. En cada proyecto, Settings > API: copia `Project URL`, la clave `anon`/publishable, la `service_role` y el `JWT Secret` (Settings > API > JWT Settings; si tu proyecto usa claves asimétricas, usa el secreto heredado).
3. Settings > General: copia el `Reference ID` (es el `SUPABASE_PROJECT_REF_*`).
4. Account > Access Tokens: crea un token para la CLI (`SUPABASE_ACCESS_TOKEN`).
5. Authentication > URL Configuration: pon como `Site URL` el dominio del entorno y añade como redirecciones el dominio de QA y `http://localhost:5173`.
6. (Segunda etapa, opcional) Google: Authentication > Providers > Google, con credenciales de Google Cloud. No hace falta para el primer despliegue.

## 2. Vercel

1. Importa el repositorio en vercel.com. El framework (Vite), el build y `dist` ya están en `vercel.json`.
2. Settings > Git: rama de producción = `main`. La rama `main-online` queda como Preview; en Settings > Domains asigna un dominio a esa rama (p. ej. `qa-...vercel.app`).
3. Settings > Environment Variables: crea cada variable con su ámbito.
   - Producción (Production): las del proyecto Supabase `production` y el Sentry de producción.
   - QA (Preview, todas las ramas): las del proyecto Supabase `qa`. Nunca pongas claves de `production` en Preview.
   - Públicas: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SENTRY_DSN`, `VITE_APP_ENV` (`production` o `qa`), `VITE_TURNSTILE_SITE_KEY`.
   - Secretas: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `SENTRY_DSN`, `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`, `TURNSTILE_SECRET_KEY`, `AUTH_EMAIL_DOMAIN`, `AUTH_IP_SALT`.
4. Comprobación: tras el primer despliegue, `GET https://<dominio>/api/salud` con `Authorization: Bearer <token de un usuario>` devuelve `{ "ok": true, "user_id": "...", "entorno": "qa" }`. Verifica que `entorno` coincide con el dominio.

## 3. Sentry

1. En sentry.io crea la organización y dos proyectos: `batalla-naval-web` (plataforma React) y `batalla-naval-api` (Node). Copia ambos DSN.
2. Settings > Developer Settings > Internal Integration (o Auth Token de organización) con permisos `project:releases` y `org:read` para subir source maps: es `SENTRY_AUTH_TOKEN`. `SENTRY_ORG` y `SENTRY_PROJECT` son los slugs.
3. Los entornos `qa` y `production` aparecen solos al llegar el primer evento. El `release` es el hash del commit.
4. Sentry solo arranca si hay DSN, fuera de desarrollo y fuera de las pruebas. El cliente y las funciones eliminan correos, cabeceras y tokens antes de enviar; solo se envía el id interno del usuario.

## 4. GitHub (CI y migraciones)

1. Settings > Environments: crea `qa` y `production`. En `production` activa **Required reviewers** (aprobación manual).
2. En cada entorno define los secretos: `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` y `SUPABASE_PROJECT_REF_QA` (en `qa`) / `SUPABASE_PROJECT_REF_PROD` (en `production`). Cada entorno solo ve el de su proyecto.
3. Settings > Branches: protege `main` y `main-online` exigiendo que pasen `Typecheck, pruebas y build` y `Validar migraciones (base temporal)`.

## 5. Flujo de migraciones

1. **Crear:** archivo numerado en `supabase/migrations/` (`0002_nombre.sql`), solo SQL, idempotente cuando sea posible. Toda tabla nueva lleva RLS (se activa sola) y sus políticas, más una prueba en `tests/online/` con el arnés (`tests/online/harness.ts`).
2. **Validar en local:** `npx playwright test tests/online` (PGlite, sin Docker). Con Docker: `supabase start && supabase db reset` y luego el comprobador `supabase/tests/rls_activo.sql`.
3. **Validar en CI:** el job `Validar migraciones` repite `supabase db reset` en una base temporal y comprueba RLS.
4. **Aplicar a QA:** al fusionar el PR en `main-online`, el job `Aplicar migraciones a QA` ejecuta `supabase db push` contra el proyecto `qa`.
5. **Aplicar a producción:** al fusionar `main-online` en `main`, el job de producción espera la aprobación manual y ejecuta `supabase db push` contra `production`.
6. **Rollback manual:** las migraciones no se editan una vez aplicadas. Para deshacer, escribe una migración nueva que revierta el cambio (`0003_revertir_0002.sql`) y aplícala por el mismo flujo. En emergencia, en el SQL Editor del panel de Supabase del entorno afectado ejecuta la reversión y registra la migración correspondiente; haz antes una copia (Database > Backups). Nunca reviertas producción sin haberlo ensayado en QA.

## 6. Acceso por usuario y clave (cambio `online-auth-perfil`)

Pasos manuales del dueño; el código ya está en `api/auth/*` y `api/account.ts`. Las funciones leen `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_ANON_KEY` (para `signInWithPassword` en el servidor), `SUPABASE_JWT_SECRET`, `TURNSTILE_SECRET_KEY`, `AUTH_IP_SALT` y `AUTH_EMAIL_DOMAIN` (opcional; por defecto `jugadores.interno`).

1. **Migraciones:** `0002_profiles.sql` y `0003_auth_attempts.sql` (flujo de la sección 5). Para consultar a otros jugadores el cliente usa la vista `public_profiles`; la tabla `profiles` solo expone `id, nickname, friend_code, general_seed` y solo permite actualizar `general_seed` del propio perfil.
2. **Desactivar el alta pública y la confirmación de correo** (en cada proyecto): Authentication > Sign In / Providers > Email: *Confirm email* = desactivado; Authentication > Sign In / Providers (ajustes generales): *Allow new users to sign up* = desactivado. En local ya está en `supabase/config.toml` (`enable_signup = false`). Comprobación: `node scripts/prueba_signup_bloqueado.mjs` (pega la salida aquí).
3. **Prototipo del día 1 (dominio técnico):** con las variables `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` y `VITE_SUPABASE_ANON_KEY` del proyecto **QA** exportadas, ejecuta `node scripts/prototipo_auth.mjs`. Si Supabase acepta `prueba_dia1@jugadores.interno`, deja `AUTH_EMAIL_DOMAIN=jugadores.interno`; si lo rechaza, anota el error aquí y elige un dominio propio (`AUTH_EMAIL_DOMAIN=tu-dominio.example`). Salida real del script: _pendiente (requiere el proyecto QA)_.
4. **Turnstile:** en dash.cloudflare.com > Turnstile crea un sitio para QA y otro para producción (modo *Managed*, dominios del entorno y `localhost`). La *Site key* es `VITE_TURNSTILE_SITE_KEY` y la *Secret key* es `TURNSTILE_SECRET_KEY`. Para pruebas locales Cloudflare ofrece claves de prueba documentadas. Si Turnstile cae, el registro se bloquea (falla cerrado); el acceso no.
5. **`AUTH_IP_SALT`:** genera una cadena aleatoria larga distinta por entorno (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`). Cambiarla reinicia los contadores de IP.
6. Variables nuevas en Vercel (Production y Preview): `AUTH_EMAIL_DOMAIN`, `AUTH_IP_SALT`, `TURNSTILE_SECRET_KEY` (secretas) y `VITE_TURNSTILE_SITE_KEY` (pública).

## Límites gratuitos a vigilar

Supabase (plan gratuito): base de 500 MB, 200 conexiones Realtime simultáneas, pausa por inactividad de 7 días. Vercel (Hobby): funciones de hasta 10 s en este proyecto, sin WebSockets propios y sin cron frecuente (por eso la expiración de salas usará `pg_cron` de Supabase). Sentry gratuito: cuota mensual de eventos; la muestra de trazas es del 20 %.


## 7. Estado real del proyecto Supabase `battleship` (2026-12-23)

Hecho con la CLI (`supabase link` + `db push --remote`) y la API de gestión, sin pasar claves por el chat:

- Proyecto `battleship` (región us-west-2). Supabase lo etiqueta «production»; se usa por ahora como único entorno (QA). Cuando exista el proyecto de producción real, repetir estos pasos allí.
- Migraciones 0001 a 0007 aplicadas; 9 tablas con RLS; `pg_cron` activo con la tarea `expire_rooms` cada minuto; políticas de presencia en `realtime.messages`.
- Autenticación: alta pública desactivada, confirmación de correo desactivada, clave mínima de 8, usuarios anónimos desactivados.
- Prototipo del dominio técnico: `jugadores.interno` **aceptado** por Supabase (createUser y signInWithPassword).
- Verificado: la clave pública (anon) no puede leer ni escribir ninguna tabla protegida.
- Secretos: solo en `.env` local (ignorado por git). Rotar la contraseña de la base de datos y revocar el token de acceso personal al terminar la configuración.

Realtime (configurado por API): `private_only=true` y `presence_enabled=true`. Límites reales del plan actual: 200 usuarios concurrentes, 20 eventos de presencia por segundo y 100 canales por cliente (con un canal por amigo, conviene limitar la lista a ~50 amigos).

Eventos de sala por Realtime: el cliente necesita `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` en el build (ya usadas por presencia/retos) y la migración `0008_realtime_canales.sql` aplicada; no hay más configuración (la CSP ya permite `wss://*.supabase.co`). Cada partida abre 1 canal por jugador (se suma a los de presencia: respeta el límite de 100 canales por cliente). Si Realtime falla, el sondeo sigue funcionando.

Pendiente en el panel: Turnstile (CAPTCHA) en Authentication → Attack Protection cuando exista la cuenta de Cloudflare, y las variables en Vercel.
