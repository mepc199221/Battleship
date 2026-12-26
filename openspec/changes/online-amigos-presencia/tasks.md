## 1. Base de datos

- [x] 1.1 Migración `0004_amistades.sql`: tabla, restricciones, índice único de par y `check` de no auto-amistad (agente: online-backend-BS-dev). Criterio: rechaza pares duplicados en cualquier orden. Verificación: pruebas SQL en `supabase/tests/friendships.sql`.
  - Evidencia: tests/online/amistades.spec.ts «restricciones» y «aplica…idempotente»; `npx playwright test tests/online --reporter=line` → 46 passed. Las pruebas están en `tests/online/` (PGlite), no en `supabase/tests/`.
- [x] 1.2 Políticas RLS de lectura solo para participantes y sin escrituras directas (agente: online-backend-BS-dev). Criterio: un tercero no lee filas y el cliente no inserta. Verificación: pruebas SQL con tres identidades.
  - Evidencia: «RLS: un tercero no ve filas…» (tres identidades, anon, escritura directa denegada); `npx playwright test tests/online --reporter=line` → 46 passed.
- [x] 1.3 RPC `send_friend_request` por código o apodo con límite de 20 pendientes, bloqueos y respuesta uniforme ante inexistente (agente: online-backend-BS-dev). Criterio: cubre los escenarios de la spec. Verificación: pruebas SQL por escenario.
  - Evidencia: pruebas de código/apodo, errores uniformes, límite de 20, `lookup_invite`; `npx playwright test tests/online --reporter=line` → 46 passed. Apodo exacto sin mayúsculas; comodines no coinciden.
- [x] 1.4 RPC `respond_friend_request` y `cancel_friend_request` con validación de autoría (agente: online-backend-BS-dev). Criterio: solo el destinatario acepta y solo el remitente cancela. Verificación: pruebas SQL.
  - Evidencia: «responder: solo el destinatario…»; `npx playwright test tests/online --reporter=line` → 46 passed.
- [x] 1.5 RPC `remove_friend`, `block_user` y `unblock_user` (agente: online-backend-BS-dev). Criterio: bloquear elimina la amistad y el bloqueado no ve el bloqueo. Verificación: pruebas SQL.
  - Evidencia: «eliminar amigo» y «bloquear…»; `npx playwright test tests/online --reporter=line` → 46 passed.
- [x] 1.6 Resolver solicitudes cruzadas simultáneas como aceptación (agente: online-backend-BS-dev). Criterio: nunca quedan dos filas. Verificación: prueba SQL de concurrencia.
  - Evidencia: «solicitudes cruzadas…»: queda una fila `accepted`; el índice único de par rechaza duplicados. Limitación: PGlite es de una sola conexión, no se probó concurrencia real (bloqueo asesor por par en la RPC sin verificar bajo carga); `npx playwright test tests/online --reporter=line` → 46 passed.

## 2. Presencia

- [ ] 2.1 Decidir y documentar el modelo de canal privado frente a canal por persona según los límites de Realtime (agente: online-backend-BS-dev). Criterio: decisión con prueba de concepto en QA. Verificación: nota en `design.md` y demostración de que un no-amigo no recibe presencia.
  - Parcial (sin marcar: falta prueba con Realtime real): decisión documentada en design.md (canal por persona). Sin prueba de concepto en Realtime real: solo políticas en PGlite.
- [ ] 2.2 Políticas de autorización de Realtime para que solo los amigos aceptados reciban la presencia (agente: online-backend-BS-dev). Criterio: no amigos y bloqueados no reciben nada. Verificación: pruebas con tres clientes Realtime.
  - Parcial (sin marcar: falta prueba con Realtime real): políticas `presencia_leer_amigos`/`presencia_publicar_propia`; pruebas «presencia» en PGlite (no amigo, anon, bloqueado, pendiente y eliminado no reciben). Pendiente: tres clientes Realtime reales.
- [x] 2.3 Servicio `presence.ts`: publicar `online`, `away` por inactividad/visibilidad y `in_game` desde la sala (agente: online-frontend-BS-dev). Criterio: transiciones y expiración dentro de 60 s. Verificación: prueba unitaria con temporizadores simulados. _Nota: verificado con dobles (API y presencia simuladas)._
- [ ] 2.4 Garantizar que la carga contiene solo `user_id` y `status` (agente: online-seguridad-BS-tester-qa). Criterio: no hay otros campos. Verificación: prueba que inspecciona la carga publicada.
- [x] 2.5 Degradación sin tiempo real: lista sin estados y juego intacto (agente: online-frontend-BS-dev). Criterio: sin errores visibles. Verificación: prueba E2E con Realtime bloqueado. _Nota: verificado con presencia simulada (`realtime=0`), no con Realtime real._

## 3. Cliente de amistades

- [x] 3.1 Servicio `friends.ts` con las llamadas RPC y errores en español (agente: online-frontend-BS-dev). Criterio: mapea cada error del servidor a un mensaje claro. Verificación: pruebas unitarias con cliente simulado. _Nota: verificado con dobles (API y presencia simuladas)._
- [ ] 3.2 Pantalla `FriendsPage` con lista, estados y solicitudes recibidas/enviadas (agente: online-frontend-BS-dev). Criterio: accesible y usable en móvil. Verificación: prueba E2E y revisión con `/ux-review`. _Nota: componente y E2E con dobles hechos (`tests/e2e/online_amigos.spec.ts`); falta `/ux-review` y montarlo en App.tsx._
- [x] 3.3 Formulario «Agregar amigo» por código o apodo con validación y mensajes (agente: online-frontend-BS-dev). Criterio: cubre auto-amistad, duplicado e inexistente. Verificación: prueba E2E por escenario. _Nota: verificado con dobles (API y presencia simuladas)._
- [x] 3.4 Ruta `/invitar/<código>` y botón «Copiar enlace de invitación» con el flujo intermedio de inicio de sesión (agente: online-frontend-BS-dev). Criterio: sin sesión inicia sesión y regresa a la invitación. Verificación: prueba E2E con el doble de auth. _Nota: `InvitePage` y guardado del código listos y probados con doble; falta enrutar `/invitar/<código>` en App.tsx y la auth real._ _Verificado en E2E `online_integracion.spec.ts` (invitación sin sesión → registro → vuelve a la invitación → solicitud enviada), con el servidor simulado._
- [x] 3.5 Aceptar, rechazar, cancelar, eliminar y bloquear con confirmación en las acciones destructivas (agente: online-frontend-BS-dev). Criterio: la lista se actualiza sin recargar. Verificación: prueba E2E. _Nota: verificado con dobles (API y presencia simuladas)._

## 4. QA y seguridad

- [ ] 4.1 Prueba E2E con dos navegadores: A invita, B acepta y ambos se ven con estado en línea (agente: online-e2e-BS-tester-qa). Criterio: estado actualizado en menos de 5 s. Verificación: ejecución con evidencia.
- [ ] 4.2 Prueba E2E de desconexión: B cierra la pestaña y A lo ve desconectado en 60 s (agente: online-e2e-BS-tester-qa). Criterio: se cumple el límite. Verificación: ejecución con evidencia.
- [ ] 4.3 Pruebas de abuso: spam de solicitudes, solicitud a quien bloqueó, enumeración de códigos (agente: online-seguridad-BS-tester-qa). Criterio: límites y respuestas uniformes. Verificación: pruebas automáticas y reporte.
- [ ] 4.4 Verificar que un tercero no puede leer amistades ni presencia ajenas por API ni Realtime (agente: online-seguridad-BS-tester-qa). Criterio: ningún acceso. Verificación: pruebas con identidades distintas.
- [ ] 4.5 Confirmar que la suite de 255 pruebas sigue en verde y que el juego local no cambia (agente: online-e2e-BS-tester-qa). Criterio: todo en verde. Verificación: suite completa.
