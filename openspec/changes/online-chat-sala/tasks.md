## 1. Datos y seguridad (online-backend-BS-dev)

- [x] 1.1 Migración `room_messages` con RLS: `SELECT` solo para anfitrión e invitado, sin `INSERT`/`UPDATE`/`DELETE` para clientes. Aceptación: un usuario ajeno no obtiene filas y un `INSERT` directo del cliente falla. Prueba: unitaria SQL/API en `tests/unit/chat_rls.spec.ts` (agente: online-backend-BS-dev). ✅ Verificado: `npx playwright test tests/online/chat_api.spec.ts` (11 pruebas verdes, PGlite). Prueba real en `tests/online/chat_api.spec.ts` (no `chat_rls.spec.ts`).
- [x] 1.2 Migración `chat_reports` con unicidad `(message_id, reporter_id)` y sin lectura para clientes. Aceptación: un segundo reporte del mismo mensaje no duplica la fila. Prueba: `tests/unit/chat_reports.spec.ts` (online-backend-BS-dev). ✅ Verificado: `npx playwright test tests/online/chat_api.spec.ts` (11 pruebas verdes, PGlite).
- [x] 1.3 Módulo del filtro de insultos con normalización y palabra completa. Aceptación: enmascara variantes con acentos/mayúsculas y no altera palabras legítimas. Prueba: `tests/unit/chat_filter.spec.ts` (online-backend-BS-dev). ✅ `api/_lib/chat/filter.ts`; prueba en `tests/unit/online_chat.spec.ts` (nombre real del archivo).

## 2. API del chat (online-backend-BS-dev)

- [x] 2.1 `POST /api/rooms/chat`: valida JWT, participación (`not_in_room`), longitud 1–280 (`message_empty`, `message_too_long`), filtro y guarda. Aceptación: respuestas y códigos de error según la spec. Prueba: `tests/unit/chat_api.spec.ts` (online-backend-BS-dev). ✅ Verificado: `npx playwright test tests/online/chat_api.spec.ts` (11 pruebas verdes, PGlite).
- [x] 2.2 Límite de frecuencia 1/s y 20/min por jugador en la sala (`rate_limited` con segundos de espera). Aceptación: el segundo mensaje en menos de 1 s y el vigesimoprimero en 60 s se rechazan; se recupera al pasar el tiempo. Prueba: `tests/unit/chat_rate_limit.spec.ts` con reloj simulado (online-backend-BS-dev). ✅ `api/_lib/chat/rate_limit.ts`; reloj simulado en `tests/unit/online_chat.spec.ts`. El endpoint solo debe pasarle las marcas de tiempo guardadas.
- [x] 2.3 Emitir el evento `chat` por el canal `room:<code>` tras guardar. Aceptación: el otro participante recibe el mensaje filtrado. Prueba: E2E de la tarea 5.1 (online-backend-BS-dev). ✅ Verificado: `npx playwright test tests/online/chat_api.spec.ts` (11 pruebas verdes, PGlite). Evento verificado con el emisor doble; Realtime real sin probar.
- [x] 2.4 `POST /api/rooms/chat/report` (`cannot_report_self`, duplicados ignorados). Aceptación: según los escenarios de reporte. Prueba: `tests/unit/chat_reports.spec.ts` (online-backend-BS-dev). ✅ Verificado: `npx playwright test tests/online/chat_api.spec.ts` (11 pruebas verdes, PGlite).
- [x] 2.5 Endpoint o consulta del historial: últimos 50 mensajes al entrar o reconectar. Aceptación: devuelve máximo 50 en orden cronológico solo a participantes. Prueba: `tests/unit/chat_api.spec.ts` (online-backend-BS-dev). ✅ Verificado: `npx playwright test tests/online/chat_api.spec.ts` (11 pruebas verdes, PGlite).
- [x] 2.6 Actualizar `docs/online/CONTRATOS.md` con los endpoints nuevos y la tabla `chat_reports`. Aceptación: el contrato coincide con la implementación. Prueba: revisión de la tarea 6.2 (online-backend-BS-dev). ✅ Sección «Chat y ranking» de `CONTRATOS.md`.

## 3. Interfaz (online-frontend-BS-dev)

- [x] 3.1 Componente `RoomChat`: lista de mensajes, caja de texto con contador de 280 y envío con Enter, con `data-testid` (`chat-panel`, `chat-input`, `chat-send`, `chat-message`). Aceptación: muestra el texto siempre escapado. Prueba: E2E 5.1 y 5.3 (online-frontend-BS-dev). _(Hecho y verificado contra el servidor simulado; pruebas en `tests/e2e/online_chat.spec.ts`; falta repetir contra el backend real.)_
- [x] 3.2 Mensajes rápidos y selector de emojis. Aceptación: un toque envía el mensaje y respeta el límite de frecuencia con aviso visible. Prueba: E2E 5.2 (online-frontend-BS-dev). _(Hecho y verificado contra el servidor simulado; pruebas en `tests/e2e/online_chat.spec.ts`; falta repetir contra el backend real.)_
- [x] 3.3 Silenciar y quitar silencio por sala, guardado en `localStorage`. Aceptación: los mensajes del silenciado se ocultan solo en esa vista. Prueba: E2E 5.4 (online-frontend-BS-dev). _(Hecho y verificado contra el servidor simulado; pruebas en `tests/e2e/online_chat.spec.ts`; falta repetir contra el backend real.)_
- [x] 3.4 Reportar un mensaje desde su menú con motivo y confirmación. Aceptación: se llama a la API y se muestra la confirmación; no aparece en mensajes propios. Prueba: E2E 5.4 (online-frontend-BS-dev). _(Hecho y verificado contra el servidor simulado; pruebas en `tests/e2e/online_chat.spec.ts`; falta repetir contra el backend real.)_
- [x] 3.5 Estados de carga, error, desconexión y reconexión con recuperación del historial. Aceptación: tras reconectar se ven los últimos 50 mensajes. Prueba: E2E 5.5 (online-frontend-BS-dev). _(Hecho y verificado contra el servidor simulado; pruebas en `tests/e2e/online_chat.spec.ts`; falta repetir contra el backend real.)_
- [x] 3.6 Diseño móvil del panel de chat (390 px sin desborde, plegable durante la batalla). Aceptación: sin scroll horizontal y el tablero sigue usable. Prueba: E2E 5.6 (online-frontend-BS-dev). _(Hecho y verificado contra el servidor simulado; pruebas en `tests/e2e/online_chat.spec.ts`; falta repetir contra el backend real.)_

## 4. Privacidad y observabilidad (online-backend-BS-dev)

- [x] 4.1 Filtro `beforeSend` de Sentry que elimina el cuerpo de `/api/rooms/chat`, y sin registrar el texto en los registros. Aceptación: un error simulado no contiene el mensaje. Prueba: `tests/unit/chat_privacy.spec.ts` (online-backend-BS-dev). ✅ `scrub_chat_event` conectado al `beforeSend` en `api/_lib/sentry.ts`; la lógica ya estaba probada en `tests/unit/online_chat.spec.ts`; la conexión con Sentry real no se probó (sin DSN).

## 5. Pruebas E2E con dos navegadores (online-e2e-BS-tester-qa)

- [ ] 5.1 Anfitrión e invitado intercambian mensajes en tiempo real. Aceptación: cada uno ve el mensaje del otro en menos de 2 s. Prueba: `tests/e2e/online_chat.spec.ts` (online-e2e-BS-tester-qa).
- [ ] 5.2 Límites: 281 caracteres, mensaje vacío, dos mensajes en menos de 1 s y 21 en un minuto. Aceptación: los códigos y avisos coinciden con la spec. Prueba: `tests/e2e/online_chat.spec.ts` (online-e2e-BS-tester-qa).
- [ ] 5.3 Escapado: enviar `<img src=x onerror=...>` y comprobar que se ve como texto y no se ejecuta. Aceptación: ninguna alerta ni nodo `img` en el chat. Prueba: `tests/e2e/online_chat.spec.ts` (online-e2e-BS-tester-qa).
- [ ] 5.4 Silenciar y reportar entre dos navegadores. Aceptación: el silenciado no se ve solo para quien silencia; el reporte se confirma. Prueba: `tests/e2e/online_chat.spec.ts` (online-e2e-BS-tester-qa).
- [ ] 5.5 Reconexión: un jugador cierra y vuelve a abrir la sala. Aceptación: recupera el historial. Prueba: `tests/e2e/online_chat.spec.ts` (online-e2e-BS-tester-qa).
- [ ] 5.6 Chat en móvil (viewport 390 px). Aceptación: sin desborde horizontal. Prueba: `tests/e2e/online_chat.spec.ts` (online-e2e-BS-tester-qa).

## 6. Seguridad y cierre (online-qa-seguridad)

- [ ] 6.1 Intentos de abuso: insertar directo en `room_messages`, leer una sala ajena y enviar sin ser participante. Aceptación: todos rechazados. Prueba: `tests/unit/chat_security.spec.ts` (online-qa-seguridad).
- [ ] 6.2 Revisar que el contrato, la spec y la implementación coinciden y que no hay `dangerouslySetInnerHTML` en el chat. Aceptación: informe sin hallazgos abiertos de gravedad alta. Prueba: entrada en el informe de `online-qa-seguridad` (online-qa-seguridad).
