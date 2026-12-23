## 1. Datos (online-backend-BS-dev)

- [x] 1.1 Migración de `match_results` con `UNIQUE(room_id)`, índices por ganador y perdedor, y RLS de solo lectura para participantes sin escritura de clientes. Aceptación: un `INSERT`/`UPDATE` del cliente falla y la lectura devuelve solo partidas propias. Prueba: `tests/unit/match_results_rls.spec.ts` (online-backend-BS-dev). ✅ Verificado: `npx playwright test tests/online/ranking_api.spec.ts` (7 pruebas verdes, PGlite).
- [x] 1.2 Añadir impactos de cada jugador a `match_results` si falta y actualizar `docs/online/CONTRATOS.md`. Aceptación: el contrato y la migración coinciden. Prueba: revisión de la tarea 6.2 (online-backend-BS-dev). ✅ Verificado: `npx playwright test tests/online/ranking_api.spec.ts` (7 pruebas verdes, PGlite).
- [x] 1.3 Vista `friends_ranking` con `security_invoker`: amigos aceptados en ambos sentidos, excluye bloqueados, calcula victorias, derrotas y precisión. Aceptación: cumple los escenarios de la spec. Prueba: `tests/unit/friends_ranking.spec.ts` (online-backend-BS-dev). ✅ Verificado: `npx playwright test tests/online/ranking_api.spec.ts` (7 pruebas verdes, PGlite). Vista contrastada con `build_ranking`.

## 2. Escritura de resultados (online-backend-BS-dev)

- [x] 2.1 Insertar el resultado dentro del cierre de partida (victoria y abandono) en una sola transacción. Aceptación: una partida terminada deja un único resultado, aunque el cierre se ejecute dos veces. Prueba: `tests/unit/match_close.spec.ts` (online-backend-BS-dev). ⏳ lógica pura: `build_match_result` + `record_match_result` (único por sala); ✅ la transacción ya existe en `rooms_save`/`expire_rooms` (0005, `on conflict do nothing`); verificado en `tests/online/ranking_api.spec.ts` (partida real + abandono posterior deja 1 fila).
- [x] 2.2 Regla mínima anti-amaño: no contar para el ranking las partidas con menos de 5 disparos totales (umbral configurable). Aceptación: una partida de 3 disparos no cambia el ranking. Prueba: `tests/unit/friends_ranking.spec.ts` (online-backend-BS-dev). ✅ `counts_for_ranking` (umbral 5, configurable) en `api/_lib/ranking/results.ts`; prueba en `tests/unit/online_ranking.spec.ts`.

## 3. API de lectura (online-backend-BS-dev)

- [x] 3.1 `GET /api/ranking`: exige JWT, devuelve apodo, general, victorias, derrotas y precisión sin correos, con el orden de la spec. Aceptación: orden y desempates correctos; sin sesión devuelve `unauthenticated`. Prueba: `tests/unit/ranking_api.spec.ts` (online-backend-BS-dev). ✅ Verificado: `npx playwright test tests/online/ranking_api.spec.ts` (7 pruebas verdes, PGlite).
- [x] 3.2 `GET /api/matches?cursor=`: historial propio, 20 por página, de más reciente a más antiguo. Aceptación: no devuelve partidas ajenas y pagina correctamente. Prueba: `tests/unit/matches_api.spec.ts` (online-backend-BS-dev). ✅ Verificado: `npx playwright test tests/online/ranking_api.spec.ts` (7 pruebas verdes, PGlite).
- [x] 3.3 `GET /api/matches/export?id=`: exporta al formato de la bitácora; la flota rival solo si la partida terminó; `not_in_match` si no participó. Aceptación: según los escenarios de exportación. Prueba: `tests/unit/matches_export.spec.ts` (online-backend-BS-dev). ✅ Verificado: `npx playwright test tests/online/ranking_api.spec.ts` (7 pruebas verdes, PGlite).
- [x] 3.4 Actualizar `docs/online/CONTRATOS.md` con los tres endpoints. Aceptación: el contrato coincide con la API. Prueba: revisión de la tarea 6.2 (online-backend-BS-dev). ✅ Sección «Chat y ranking» de `CONTRATOS.md`.

## 4. Interfaz (online-frontend-BS-dev)

- [x] 4.1 Pantalla de ranking con tabla de amigos, fila propia resaltada, estados de carga, vacío («agrega amigos») y error con reintento; `data-testid` `ranking-screen`, `ranking-row`. Aceptación: muestra victorias, derrotas y precisión con un decimal. Prueba: E2E 5.1 (online-frontend-BS-dev). _Nota: verificado con API simulada en `tests/e2e/online_amigos.spec.ts`; las E2E 5.x con dos navegadores siguen pendientes._
- [x] 4.2 Pantalla de historial con paginación («Cargar más»), mensaje «Aún no hay partidas online» y botón de exportar a bitácora. Aceptación: lista solo partidas propias. Prueba: E2E 5.2 (online-frontend-BS-dev). _Nota: verificado con API simulada en `tests/e2e/online_amigos.spec.ts`; las E2E 5.x con dos navegadores siguen pendientes._
- [x] 4.3 Accesos desde el menú principal y el final de la partida a ranking e historial. Aceptación: navegación de ida y vuelta sin perder la sesión. Prueba: E2E 5.2 (online-frontend-BS-dev). _Nota: menú (`online-menu-ranking`) y botón «Ver ranking» (`room-view-ranking`) del fin de partida online, verificados en `tests/e2e/online_integracion.spec.ts`._
- [x] 4.4 Diseño móvil de ambas pantallas (390 px sin desborde). Aceptación: sin scroll horizontal. Prueba: E2E 5.3 (online-frontend-BS-dev). _Nota: verificado con API simulada en `tests/e2e/online_amigos.spec.ts`; las E2E 5.x con dos navegadores siguen pendientes._

## 5. Pruebas E2E con dos navegadores (online-e2e-BS-tester-qa)

- [ ] 5.1 Dos amigos juegan una partida completa y ambos ven el ranking actualizado con 1 victoria y 1 derrota. Aceptación: cifras exactas y orden correcto. Prueba: `tests/e2e/online_ranking.spec.ts` (online-e2e-BS-tester-qa).
- [ ] 5.2 Historial: tras la partida aparece en ambos; exportar genera la nota con la flota del rival solo al terminar. Aceptación: contenido según la spec. Prueba: `tests/e2e/online_ranking.spec.ts` (online-e2e-BS-tester-qa).
- [ ] 5.3 Abandono: un jugador abandona y el otro gana; bloqueo: el bloqueado desaparece del ranking; viewport 390 px. Aceptación: resultados y vistas correctos. Prueba: `tests/e2e/online_ranking.spec.ts` (online-e2e-BS-tester-qa).

## 6. Seguridad y cierre (online-qa-seguridad)

- [ ] 6.1 Intentos de falsificar resultados: insertar o actualizar `match_results` y pedir historial o ranking ajenos. Aceptación: todos rechazados o sin datos ajenos. Prueba: `tests/unit/ranking_security.spec.ts` (online-qa-seguridad).
- [ ] 6.2 Verificar que contrato, specs y API coinciden y que las respuestas no contienen correos ni identificadores de proveedores de identidad. Aceptación: informe sin hallazgos abiertos de gravedad alta. Prueba: entrada en el informe de `online-qa-seguridad` (online-qa-seguridad).
