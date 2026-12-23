## 1. Base de pruebas de seguridad (online-qa-seguridad)

- [ ] 1.1 Helper `crear_pareja_online` y `crear_tercero` con tres identidades de prueba (anfitrión, invitado, tercero) y limpieza al terminar. Aceptación: crea y destruye sesiones sin dejar datos. Prueba: `tests/unit/helpers_online.spec.ts` (online-qa-seguridad).
- [ ] 1.2 Script de revisión de esquema que falla si una tabla de `public` no tiene RLS activo. Aceptación: detecta una tabla sin RLS en una migración de prueba. Prueba: `tests/unit/rls_esquema.spec.ts` (online-qa-seguridad).
- [ ] 1.3 Script `scripts/revisar_secretos.mjs` con patrones y lista de excepciones; permite la clave `anon` y la URL de Supabase. Aceptación: falla con una clave `service_role` de prueba y pasa con el repositorio limpio. Prueba: `tests/unit/revisar_secretos.spec.ts` (online-qa-seguridad).
- [ ] 1.4 Comprobar que `.env` está ignorado, que existe `.env.example` sin valores reales y que no hay archivos `.env` versionados. Aceptación: la revisión falla si se versiona un `.env`. Prueba: `tests/unit/revisar_secretos.spec.ts` (online-qa-seguridad).

## 2. Pruebas de RLS y escritura (online-qa-seguridad)

- [ ] 2.1 Ningún cliente lee `room_boards` del rival, ni siquiera con la clave pública y JWT propio. Aceptación: cada identidad solo ve su fila; el tercero ve cero. Prueba: `tests/unit/tablero_rival_security.spec.ts` (online-qa-seguridad).
- [ ] 2.2 Ningún cliente escribe `rooms`, `room_boards`, `room_shots`, `room_messages`, `match_results` ni `chat_reports`. Aceptación: todos los `INSERT`/`UPDATE`/`DELETE` fallan. Prueba: `tests/unit/escritura_protegida_security.spec.ts` (online-qa-seguridad).
- [ ] 2.3 La respuesta de `/api/rooms/shoot` no contiene casillas de barcos del rival. Aceptación: la respuesta solo trae resultado e id de barco hundido. Prueba: `tests/unit/shoot_privacidad_security.spec.ts` (online-qa-seguridad).

## 3. Pruebas de reglas y autenticación (online-qa-seguridad)

- [ ] 3.1 Disparo fuera de turno, repetido, casilla inexistente y flota inválida. Aceptación: errores `not_your_turn`, `cell_already_shot`, validación y `invalid_fleet`, sin cambiar el estado. Prueba: `tests/unit/reglas_servidor_security.spec.ts` (online-qa-seguridad).
- [ ] 3.2 Endpoints sin token, con token manipulado y con `player_id` falso en el cuerpo. Aceptación: 401 y el servidor usa siempre el usuario del token. Prueba: `tests/unit/auth_endpoints_security.spec.ts` (online-qa-seguridad).
- [ ] 3.3 Abuso del chat: 30 mensajes en 10 s, HTML en el mensaje y envío desde fuera de la sala. Aceptación: se rechazan los excesos y el HTML se muestra como texto. Prueba: `tests/unit/chat_security.spec.ts` y `tests/e2e/online_chat.spec.ts` (online-qa-seguridad).

## 4. Privacidad y entornos (online-qa-seguridad)

- [ ] 4.1 Prueba de `beforeSend` de Sentry: solo id interno, sin correo, nombre, chat ni flota. Aceptación: los eventos simulados salen limpios. Prueba: `tests/unit/sentry_sin_pii.spec.ts` (online-qa-seguridad).
- [ ] 4.2 Verificar que Sentry está desactivado en Playwright (variable de entorno). Aceptación: ninguna prueba E2E envía eventos. Prueba: `tests/unit/sentry_sin_pii.spec.ts` (online-qa-seguridad).
- [ ] 4.3 Verificar CORS por entorno y atributos `Secure`/`HttpOnly`/`SameSite` de las cookies. Aceptación: un origen no listado no recibe cabeceras permisivas; QA no admite el dominio de producción. Prueba: `tests/unit/cors_cookies_security.spec.ts` (online-qa-seguridad).

## 5. Matriz y pruebas con dos navegadores (online-e2e-BS-tester-qa)

- [ ] 5.1 Crear `docs/online/MATRIZ_E2E.md` con escenario, spec, prueba y estado, enlazando los escenarios de los seis cambios online. Aceptación: cada escenario crítico tiene una prueba o figura como pendiente. Prueba: `tests/unit/matriz_e2e.spec.ts` verifica que los archivos citados existen (online-e2e-BS-tester-qa).
- [ ] 5.2 Pruebas de desconexión, reconexión, abandono y turno agotado con dos contextos. Aceptación: cumple los escenarios de «Escenarios de desconexión y tiempos». Prueba: `tests/e2e/online_desconexion.spec.ts` (online-e2e-BS-tester-qa).
- [ ] 5.3 Partida completa 1 contra 1 con chat y ranking como prueba de humo de punta a punta. Aceptación: se juega, termina y aparece en ranking e historial de ambos. Prueba: `tests/e2e/online_humo.spec.ts` (online-e2e-BS-tester-qa).
- [ ] 5.4 Regresión: la suite existente (255 pruebas) y el juego local sin cuenta siguen en verde. Aceptación: todas pasan sin Supabase. Prueba: `npx playwright test` completo (online-e2e-BS-tester-qa).

## 6. Informe y criterios de promoción (online-qa-seguridad)

- [ ] 6.1 Ejecutar `/security-audit` y redactar `docs/online/INFORME_SEGURIDAD.md` con hallazgos por gravedad, estado y prueba que los cubre. Aceptación: ningún hallazgo alto o medio abierto. Prueba: revisión del informe (online-qa-seguridad).
- [ ] 6.2 Redactar la lista de «listo para promover a `main`» (suite en verde, matriz completa, informe limpio, traza de Sentry de punta a punta en QA, migraciones aplicadas primero en producción, una semana de uso real). Aceptación: la lista existe y cada punto es verificable. Prueba: revisión por el agente `online-release` (online-qa-seguridad).
- [ ] 6.3 Verificar en QA una traza de Sentry de punta a punta (clic, API y base de datos) y adjuntar la captura al informe. Aceptación: la traza aparece en el entorno `qa`. Prueba: evidencia en el informe (online-qa-seguridad).
