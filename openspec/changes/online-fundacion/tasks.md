## 1. Cuentas, proyectos y variables (manual del dueño con apoyo del agente)

- [ ] 1.1 Documentar en `docs/online/SETUP.md` los pasos para crear los proyectos Supabase `qa` y `production`, el proyecto Vercel y los proyectos Sentry (agente: online-backend-BS-dev). Criterio: un tercero puede seguirlo sin preguntas. Verificación: revisión del documento contra el esquema de variables.
- [ ] 1.2 Crear `.env.example` con todas las variables del diseño (incluidas las de Turnstile y de acceso por usuario y clave; Google OAuth queda como opcional de segunda etapa), separadas en públicas y secretas, sin valores (agente: online-backend-BS-dev). Criterio: cada variable tiene descripción y entorno. Verificación: script `npm run env:check` que falla si falta alguna en `.env.example`.
- [ ] 1.3 Añadir `.env*` (excepto `.env.example`) a `.gitignore` y una prueba que busque patrones de secretos en el repo (agente: online-seguridad-BS-tester-qa). Criterio: la búsqueda no encuentra claves reales. Verificación: prueba unitaria `tests/unit/sin_secretos.spec.ts`.

## 2. Base de datos y migraciones

- [ ] 2.1 Crear `supabase/config.toml` y la migración `0001_base.sql` con extensiones (`pgcrypto`), función `set_updated_at` y política de RLS por defecto (agente: online-backend-BS-dev). Criterio: aplica en un proyecto vacío y es idempotente. Verificación: `supabase db reset` local sin errores.
- [ ] 2.2 Añadir una comprobación SQL que falle si alguna tabla de `public` no tiene RLS activo (agente: online-seguridad-BS-tester-qa). Criterio: devuelve 0 tablas sin RLS. Verificación: script `supabase/tests/rls_activo.sql` ejecutado en la CI.
- [ ] 2.3 Documentar el flujo de migraciones (crear, validar, aplicar a QA, aplicar a producción) en `docs/online/SETUP.md` (agente: online-backend-BS-dev). Criterio: incluye el rollback manual. Verificación: revisión.

## 3. Utilidades de la API

- [ ] 3.1 Crear `api/_lib/errores.ts` con el tipo de error estable y sus códigos (`unauthenticated`, `invalid_token`, `method_not_allowed`, `internal_error`, `config_error`) (agente: online-backend-BS-dev). Criterio: respuesta `{ error: { code, message } }`. Verificación: prueba unitaria de serialización.
- [ ] 3.2 Crear `api/_lib/auth.ts` que verifica el JWT de Supabase y devuelve el id de usuario (agente: online-backend-BS-dev). Criterio: rechaza ausente, mal formado, firmado con otra clave y caducado. Verificación: pruebas unitarias con tokens generados en la prueba.
- [ ] 3.3 Crear `api/_lib/handler.ts` que valida método, autentica, captura errores y los reporta a Sentry (agente: online-backend-BS-dev). Criterio: 401/405/500 con el formato del contrato. Verificación: pruebas unitarias del envoltorio.
- [ ] 3.4 Crear `api/_lib/supabase_admin.ts` con el cliente de servicio, que falla con `config_error` si faltan variables (agente: online-backend-BS-dev). Criterio: no expone valores en el mensaje. Verificación: prueba unitaria.
- [ ] 3.5 Crear `api/salud.ts` (GET autenticado) que devuelve `{ ok: true, user_id }` (agente: online-backend-BS-dev). Criterio: sirve de prueba de humo del despliegue. Verificación: prueba unitaria y llamada manual en QA.

## 4. Sentry

- [ ] 4.1 Crear `src/services/sentry_client.ts` con inicio condicionado, `beforeSend` que limpia PII y `setUser({ id })` (agente: online-frontend-BS-dev). Criterio: no inicia sin DSN, en desarrollo ni en test mode. Verificación: prueba unitaria de `beforeSend` y de las condiciones.
- [ ] 4.2 Integrar `@sentry/vite-plugin` para subir source maps con release = commit solo en builds de Vercel (agente: online-backend-BS-dev). Criterio: el build local sin token no falla. Verificación: `npm run build` sin variables termina bien.
- [ ] 4.3 Integrar `@sentry/node` en `api/_lib/handler.ts` con entorno y release (agente: online-backend-BS-dev). Criterio: un error forzado en QA aparece con stack legible. Verificación: prueba manual documentada con captura del evento.
- [ ] 4.4 Garantizar que Playwright no envía eventos (agente: online-e2e-BS-tester-qa). Criterio: ninguna petición a `sentry.io` durante la suite. Verificación: prueba E2E que escucha peticiones de red.
- [ ] 4.5 Revisar que ningún evento de ejemplo contenga correo, nombre o tokens (agente: online-seguridad-BS-tester-qa). Criterio: pasa con eventos sintéticos con PII. Verificación: prueba unitaria con correos, cabeceras y URLs de ejemplo.

## 5. Vercel y entornos

- [ ] 5.1 Crear `vercel.json` con la carpeta de salida, funciones y cabeceras de seguridad básicas (agente: online-backend-BS-dev). Criterio: el build de Vercel termina y sirve el cliente. Verificación: despliegue de prueba en QA.
- [ ] 5.2 Configurar el mapeo rama→entorno y variables por entorno (producción, QA y previews) (agente: online-backend-BS-dev). Criterio: QA usa variables de `qa` y producción las de `production`. Verificación: `api/salud` informa el entorno y se contrasta en cada despliegue.
- [ ] 5.3 Añadir el cliente `src/services/supabase_client.ts` que no se crea sin variables (agente: online-frontend-BS-dev). Criterio: sin variables el juego local funciona. Verificación: prueba E2E sin variables y suite completa en verde.

## 6. Integración continua

- [ ] 6.1 Crear `.github/workflows/online-ci.yml` con typecheck, pruebas, build y validación de migraciones sobre base temporal (agente: online-backend-BS-dev). Criterio: falla si algo falla. Verificación: PR de prueba con un error de tipos que debe fallar.
- [ ] 6.2 Añadir el job de migraciones a QA al fusionar en `main-online` y a producción en `main` con entorno protegido (agente: online-backend-BS-dev). Criterio: producción exige aprobación manual. Verificación: ejecución en un proyecto de QA.
- [ ] 6.3 Verificación final de la fundación: suite de 255 pruebas en verde y despliegue de QA con `api/salud` respondiendo (agente: online-e2e-BS-tester-qa). Criterio: todo en verde y evidencia adjunta. Verificación: comandos y salida guardados en el PR.
