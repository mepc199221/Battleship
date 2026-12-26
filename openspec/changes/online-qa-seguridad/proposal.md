## Why

El modo online introduce cuentas, datos de otras personas y reglas de juego que el cliente no debe poder romper. El mayor riesgo es filtrar el tablero del rival o permitir escrituras que no corresponden; un error aquí invalida todo el juego. Hace falta una capacidad transversal de verificación, con pruebas automáticas desde el día 2, y criterios claros para decidir cuándo QA (`main-online`) está listo para promoverse a `main`.

## What Changes

- Suite automática de seguridad: ningún cliente lee `room_boards` del rival ni escribe `rooms`, `room_boards`, `room_shots` o `match_results`.
- Pruebas de abuso: chat, disparos fuera de turno o repetidos, y flotas inválidas.
- Revisión automática de secretos en el repositorio y de que no se versionen claves.
- Verificación de que Sentry no recibe PII (correo, nombre, texto del chat).
- Verificación de CORS, cookies y orígenes permitidos por entorno.
- Matriz de pruebas E2E con dos navegadores que enlaza cada prueba con los escenarios de las specs.
- Criterios de «listo para promover a `main`» y un informe final de la semana con `/security-audit`.

## Capabilities

### New Capabilities
- `online-security-verification`: pruebas y controles automáticos de seguridad y privacidad del modo online.
- `online-release-readiness`: matriz E2E con dos navegadores, criterios de promoción a `main` e informe final.

### Modified Capabilities
<!-- Ninguna. -->

## Fuera de alcance

- Pruebas de penetración profesionales, pruebas de carga y de denegación de servicio.
- Cumplimiento legal formal (RGPD, términos y política de privacidad): queda como pendiente de decisión del propietario.
- Anti-trampas avanzado (detección de bots o de automatización de disparos).
- Auditorías de las cuentas de Supabase, Vercel, Sentry, Cloudflare (Turnstile) y, en la segunda etapa, Google más allá de la configuración del repositorio.

## Impacto

- **Pruebas nuevas:** `tests/unit/*_security.spec.ts`, `tests/e2e/online_*.spec.ts` y un script de revisión de secretos.
- **CI:** la verificación de secretos y las pruebas de seguridad se ejecutan en cada PR hacia `main-online`.
- **Documentación:** informe en `docs/online/INFORME_SEGURIDAD.md` y matriz en `docs/online/MATRIZ_E2E.md`.
- **Seguridad y privacidad:** este cambio no añade datos; solo verifica y endurece. Las pruebas usan el proyecto Supabase de QA o dobles de prueba, nunca producción, y Sentry se desactiva en las pruebas.
