## 1. Cuentas, proyectos y variables (manual del dueño con apoyo del agente)

- [x] 1.1 Documentar en `docs/online/SETUP.md` los pasos para crear los proyectos Supabase `qa` y `production`, el proyecto Vercel y los proyectos Sentry (agente: online-backend-dev). Criterio: un tercero puede seguirlo sin preguntas. Verificación: revisión del documento contra el esquema de variables. Evidencia: `docs/online/SETUP.md` (variables contrastadas con `.env.example`; falta que el dueño la siga con cuentas reales).
- [x] 1.2 Crear `.env.example` con todas las variables del diseño, separadas en públicas y secretas, sin valores (agente: online-backend-dev). Criterio: cada variable tiene descripción y entorno. Verificación: script `npm run env:check` que falla si falta alguna en `.env.example`. Evidencia: `npm run env:check` → `.env.example correcto: 17 variables requeridas, sin valores.`
- [x] 1.3 Añadir `.env*` (excepto `.env.example`) a `.gitignore` y una prueba que busque patrones de secretos en el repo (agente: online-qa-seguridad). Criterio: la búsqueda no encuentra claves reales. Verificación: prueba unitaria `tests/unit/sin_secretos.spec.ts`. Evidencia: `npx playwright test tests/unit/sin_secretos.spec.ts` → 3 passed.

## 2. Base de datos y migraciones

- [ ] 2.1 Crear `supabase/config.toml` y la migración `0001_base.sql` con extensiones (`pgcrypto`), función `set_updated_at` y política de RLS por defecto (agente: online-backend-dev). Criterio: aplica en un proyecto vacío y es idempotente. Verificación: `supabase db reset` local sin errores. Estado: Implementado y verificado en PGlite (`tests/online/migracion_base.spec.ts`: aplica en base vacía e idempotente); falta `supabase db reset` real (lo ejecuta la CI o Docker con la CLI).
- [ ] 2.2 Añadir una comprobación SQL que falle si alguna tabla de `public` no tiene RLS activo (agente: online-qa-seguridad). Criterio: devuelve 0 tablas sin RLS. Verificación: script `supabase/tests/rls_activo.sql` ejecutado en la CI. Estado: Script `supabase/tests/rls_activo.sql` hecho y probado en PGlite; falta su ejecución en la CI real.
- [x] 2.3 Documentar el flujo de migraciones (crear, validar, aplicar a QA, aplicar a producción) en `docs/online/SETUP.md` (agente: online-backend-dev). Criterio: incluye el rollback manual. Verificación: revisión. Evidencia: sección 5 de `docs/online/SETUP.md` (incluye rollback manual).

## 3. Utilidades de la API

- [x] 3.1 Crear `api/_lib/errores.ts` con el tipo de error estable y sus códigos (`unauthenticated`, `invalid_token`, `method_not_allowed`, `internal_error`, `config_error`) (agente: online-backend-dev). Criterio: respuesta `{ error: { code, message } }`. Verificación: prueba unitaria de serialización. Evidencia: `tests/unit/api_errores_auth.spec.ts` (pasa).
- [x] 3.2 Crear `api/_lib/auth.ts` que verifica el JWT de Supabase y devuelve el id de usuario (agente: online-backend-dev). Criterio: rechaza ausente, mal formado, firmado con otra clave y caducado. Verificación: pruebas unitarias con tokens generados en la prueba. Evidencia: `tests/unit/api_errores_auth.spec.ts`, tokens HS256 firmados en la prueba (pasa).
- [x] 3.3 Crear `api/_lib/handler.ts` que valida método, autentica, captura errores y los reporta a Sentry (agente: online-backend-dev). Criterio: 401/405/500 con el formato del contrato. Verificación: pruebas unitarias del envoltorio. Evidencia: `tests/unit/api_handler.spec.ts` (401/405/500, pasa).
- [x] 3.4 Crear `api/_lib/supabase_admin.ts` con el cliente de servicio, que falla con `config_error` si faltan variables (agente: online-backend-dev). Criterio: no expone valores en el mensaje. Verificación: prueba unitaria. Evidencia: `tests/unit/api_handler.spec.ts` (cliente admin, pasa).
- [x] 3.5 Crear `api/salud.ts` (GET autenticado) que devuelve `{ ok: true, user_id }` (agente: online-backend-dev). Criterio: sirve de prueba de humo del despliegue. Verificación: prueba unitaria y llamada manual en QA. Evidencia: `tests/unit/api_handler.spec.ts` (api/salud, pasa). La llamada manual en QA sigue pendiente de cuentas.

## 4. Sentry

- [x] 4.1 Crear `src/services/sentry_client.ts` con inicio condicionado, `beforeSend` que limpia PII y `setUser({ id })` (agente: online-frontend-dev). Criterio: no inicia sin DSN, en desarrollo ni en test mode. Verificación: prueba unitaria de `beforeSend` y de las condiciones. Evidencia: `tests/unit/sentry_y_cliente.spec.ts` (pasa).
- [x] 4.2 Integrar `@sentry/vite-plugin` para subir source maps con release = commit solo en builds de Vercel (agente: online-backend-dev). Criterio: el build local sin token no falla. Verificación: `npm run build` sin variables termina bien. Evidencia: `npm run build` sin variables termina bien (`built in 3.82s`).
- [ ] 4.3 Integrar `@sentry/node` en `api/_lib/handler.ts` con entorno y release (agente: online-backend-dev). Criterio: un error forzado en QA aparece con stack legible. Verificación: prueba manual documentada con captura del evento. Estado: Código hecho (`api/_lib/sentry.ts`, `handler.ts`); falta la prueba manual en QA con cuenta de Sentry.
- [x] 4.4 Garantizar que Playwright no envía eventos (agente: online-qa-e2e). Criterio: ninguna petición a `sentry.io` durante la suite. Verificación: prueba E2E que escucha peticiones de red. Evidencia: `tests/online/sentry_desactivado.spec.ts` (ninguna petición a sentry.io; pasa).
- [x] 4.5 Revisar que ningún evento de ejemplo contenga correo, nombre o tokens (agente: online-qa-seguridad). Criterio: pasa con eventos sintéticos con PII. Verificación: prueba unitaria con correos, cabeceras y URLs de ejemplo. Evidencia: `tests/unit/sentry_y_cliente.spec.ts`, eventos sintéticos con PII (pasa).

## 5. Vercel y entornos

- [ ] 5.1 Crear `vercel.json` con la carpeta de salida, funciones y cabeceras de seguridad básicas (agente: online-backend-dev). Criterio: el build de Vercel termina y sirve el cliente. Verificación: despliegue de prueba en QA. Estado: `vercel.json` creado; falta el despliegue de prueba.
- [ ] 5.2 Configurar el mapeo rama→entorno y variables por entorno (producción, QA y previews) (agente: online-backend-dev). Criterio: QA usa variables de `qa` y producción las de `production`. Verificación: `api/salud` informa el entorno y se contrasta en cada despliegue.
- [x] 5.3 Añadir el cliente `src/services/supabase_client.ts` que no se crea sin variables (agente: online-frontend-dev). Criterio: sin variables el juego local funciona. Verificación: prueba E2E sin variables y suite completa en verde. Evidencia: `tests/unit/sentry_y_cliente.spec.ts` + suite completa sin variables: 293 passed.

## 6. Integración continua

- [ ] 6.1 Crear `.github/workflows/online-ci.yml` con typecheck, pruebas, build y validación de migraciones sobre base temporal (agente: online-backend-dev). Criterio: falla si algo falla. Verificación: PR de prueba con un error de tipos que debe fallar. Estado: Workflow `.github/workflows/online-ci.yml` creado; falta ejecutarlo en GitHub (PR con error de tipos).
- [ ] 6.2 Añadir el job de migraciones a QA al fusionar en `main-online` y a producción en `main` con entorno protegido (agente: online-backend-dev). Criterio: producción exige aprobación manual. Verificación: ejecución en un proyecto de QA. Estado: Jobs `migrar-qa` y `migrar-produccion` escritos; falta entorno protegido y ejecución con cuentas.
- [ ] 6.3 Verificación final de la fundación: suite de 255 pruebas en verde y despliegue de QA con `api/salud` respondiendo (agente: online-qa-e2e). Criterio: todo en verde y evidencia adjunta. Verificación: comandos y salida guardados en el PR.
