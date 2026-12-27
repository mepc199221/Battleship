## Why

El modo online necesita una base común antes de construir funciones: bases de datos separadas para QA y producción, un despliegue por rama, una API que sepa quién llama y trazas de errores. Sin esto cada cambio posterior (login, amigos, salas) tendría que inventar su propia infraestructura y se arriesga mezclar datos de pruebas con los reales.

## What Changes

- Dos proyectos Supabase: `qa` (rama `main-online`) y `production` (rama `main`), con una migración base `0001` (extensiones, utilidades y convenciones de RLS).
- Proyecto Vercel con despliegue de producción desde `main` y de QA desde `main-online`; previews de `online/<tema>` apuntando a QA.
- Carpeta `api/` con una utilidad que verifica el JWT de Supabase en cada petición y un formato de error estable.
- Variables de entorno documentadas en `.env.example`, sin ningún secreto en el repositorio.
- Sentry en cliente (`@sentry/react`) y funciones (`@sentry/node`), con entornos `qa` y `production`, release igual al commit, subida de source maps y limpieza de datos personales; desactivado en las pruebas Playwright.
- CI de GitHub Actions que corre typecheck, pruebas y valida/aplica migraciones.
- El juego local sigue funcionando sin Supabase configurado.

## Capabilities

### New Capabilities
- `entornos-despliegue`: separación de entornos qa/production en Supabase y Vercel, migraciones versionadas, variables de entorno y CI.
- `observabilidad`: captura de errores y trazas en cliente y funciones, con privacidad y sin ruido en pruebas.
- `verificacion-sesion-api`: toda función de `api/` identifica al usuario por su JWT de Supabase y responde errores con formato estable.

### Modified Capabilities

## Impact

- Archivos nuevos: `supabase/migrations/0001_*.sql`, `api/_lib/*`, `.env.example`, `vercel.json`, `.github/workflows/online-ci.yml`.
- Dependencias: `@supabase/supabase-js`, `@sentry/react`, `@sentry/node`, `@sentry/vite-plugin`.
- Cuentas externas necesarias (día 0, las crea el dueño del proyecto): Supabase, Vercel, Sentry.
- No cambia el comportamiento del juego local ni de las 255 pruebas actuales.

### Seguridad y privacidad

- Los secretos (service role de Supabase, DSN y token de Sentry) viven solo en Vercel/GitHub Secrets, nunca en el repo ni en el bundle del cliente. En el cliente solo van la URL y la clave anónima de Supabase.
- QA y producción no comparten base de datos ni claves.
- Sentry solo recibe el id interno del usuario; nunca correo ni nombre.

### Fuera de alcance

- Acceso por usuario y clave, perfiles, amigos, salas, chat y ranking (cambios posteriores). La vinculación de Gmail y Google OAuth son opcionales y de segunda etapa (`online-vinculo-gmail`); no hacen falta para el MVP.
- Dominio propio, alertas avanzadas de Sentry y monitoreo de costos.
- Soporte de la app de escritorio y Android contra el backend.
