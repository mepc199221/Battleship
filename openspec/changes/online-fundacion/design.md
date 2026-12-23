## Contexto

Vercel no admite WebSockets persistentes, por lo que el tiempo real lo da Supabase Realtime y las reglas de juego se ejecutan en funciones serverless (`api/`) que reutilizan `src/engine/`. Esta base debe quedar lista antes de los demás cambios. Contratos de datos y API: `docs/online/CONTRATOS.md`.

## Decisiones

- **Dos proyectos Supabase** (`qa`, `production`) en lugar de ramas de base de datos: más simple, claves y datos totalmente separados. Alternativa descartada: un solo proyecto con esquemas distintos (riesgo de mezclar datos).
- **Mapeo rama → entorno:** `main` = Production de Vercel; `main-online` = entorno de QA con dominio estable de la rama; `online/*` = previews que usan las variables de QA.
- **Migraciones solo por SQL versionado** con la CLI de Supabase. La CI las valida contra una base temporal (`supabase db start` + `db reset`) y las aplica a QA al fusionar en `main-online`; a producción solo al fusionar en `main`.
- **Verificación de JWT** con la clave de JWT de Supabase (`SUPABASE_JWT_SECRET`) en una utilidad `api/_lib/auth.ts`; devuelve `user_id` y nunca lee ids del cuerpo. Cliente admin (`service role`) solo dentro de `api/`.
- **Envoltorio de handlers** `api/_lib/handler.ts`: método permitido, autenticación, captura de errores, formato `{ error: { code, message } }` y reporte a Sentry.
- **Sentry:** `@sentry/react` inicia solo si existe `VITE_SENTRY_DSN` y no estamos en test mode ni en `import.meta.env.DEV`. `@sentry/node` en el envoltorio de handlers. `release` = `VERCEL_GIT_COMMIT_SHA`; `environment` = `qa|production` según `VERCEL_ENV`/rama. `@sentry/vite-plugin` sube source maps en build de Vercel. `beforeSend` elimina correos (regex), cabeceras `authorization`/`cookie` y campos `email`/`name`; `setUser({ id })`.
- **Variables:**
  - Cliente (públicas): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SENTRY_DSN`, `VITE_APP_ENV`, `VITE_TURNSTILE_SITE_KEY`.
  - Servidor (secretas): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `SENTRY_DSN`, `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`, `TURNSTILE_SECRET_KEY`, `AUTH_EMAIL_DOMAIN`, `AUTH_IP_SALT`.
  - Segunda etapa (opcional, no requeridas en el MVP): el ID y el secreto de cliente OAuth de Google se configuran en el panel de Supabase, no en estas variables.
  - CI: `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_REF_QA`, `SUPABASE_PROJECT_REF_PROD`.
- **Degradación:** si no hay variables de Supabase, el cliente de Supabase no se crea y las pantallas online no se muestran; el juego local no cambia.

## Riesgos

- Arranque en frío de las funciones: mantener `api/_lib` ligero.
- Límites gratuitos de Supabase y Vercel: documentarlos en el README y vigilar.
- Un token mal configurado en la CI podría aplicar migraciones al entorno equivocado: usar entornos de GitHub (`qa`, `production`) con secretos separados y aprobación manual para producción.

## Plan de migración

1. Crear proyectos y variables (día 0, manual del dueño). 2. Migración `0001`. 3. Utilidades de `api/` y Sentry. 4. CI. 5. Primer despliegue de QA verificado.
