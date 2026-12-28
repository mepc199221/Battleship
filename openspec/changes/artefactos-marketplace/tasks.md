Formato: `- [ ] N.M [S|M|L-relativo] Tarea (agente). Aceptación: … Prueba: …`. Cada tarea ≤ 2 h; S ≈ ≤ 1 h, M ≈ 1–2 h (las tareas grandes están partidas). Esfuerzo total relativo por fase en el título. Dependencias en «Orden y paralelismo» al final.

## 0. Recompensas de ruta (otro agente, rama `feature/historia-recompensas`; no se ejecuta aquí) · en curso

- [ ] 0.1 [S] Acordar el contrato con la Fase 0 (BS-dev-backend-online + agente de la rama). Aceptación: ids `reparacion` y `radio`, constantes exportadas de `src/engine/historia/` (efecto, daño, enfriamiento), recogibles generados de la semilla, eventos `uso` deterministas; los números provisionales de `design.md` §3 se actualizan. Prueba: nota firmada en `design.md` y test que importa las constantes.
- [ ] 0.2 [—] Recogibles en la ruta implementados y probados (agente de la Fase 0). Aceptación: Radio y Reparación recogibles, validados por reejecución. Prueba: las de esa rama.

## Estado de la Fase 1 backend (rama `feature/artefactos-fase1-backend`)

Decisiones del dueño aplicadas: moneda «Anclas» (ids y cantidades en base y API; nombres = claves de traducción); **el saldo va CIFRADO** (cambia la recomendación 11): `wallets.saldo_cifrado` + `version` en claro con compare-and-swap (`UPDATE ... WHERE version = esperada`, 0 filas = reintento) en la misma transacción que el asiento del libro; idempotencia con índice ciego HMAC único por (usuario, motivo, referencia). Migración **`0012_artefactos.sql`** (no `0011`, que ya es el ranking de historia). Sin acceso directo de clientes a ninguna tabla (RLS sin políticas y `revoke`); solo `service_role`/RPC. Una sola función nueva `api/artefactos/[accion].ts` (9 de 12). Ya no hay nombres en el catálogo (ver `docs/artefactos/CONTRATO.md`).
Desviaciones respecto a las tareas: 1.1 usa `saldo_cifrado`/`importe_cifrado` en vez de `balance`/`delta` en claro; 1.4 `art_conciliar` NO se hace (la base no puede sumar importes cifrados; la conciliación sería del servidor, pendiente); 1.6 `historia_iniciar` y `historia_registrar_fin_v2` (la antigua se conserva); 1.34 sin `kv` (va dentro del paquete). Evidencia: `tests/online/artefactos.spec.ts` (29), `tests/unit/artefactos_unidad.spec.ts` (12). Pendiente de la Fase 1: 1.16-1.24 (cliente), 1.26-1.31 (QA real, requieren Supabase), 1.36 (Sentry/seudónimo: el id ya solo se pasa como contexto interno y `traza` existe, falta ampliar el scrub), 1.39-1.41.

## 1. MVP: Anclas, tienda, cosméticos, Reparación y Radio en historia · esfuerzo L

### 1.A Datos y funciones SQL (BS-dev-backend-online)
- [x] 1.1 [M] Migración `0011_artefactos.sql` parte 1: `item_catalog`, `wallets`, `wallet_ledger` (con `origen`, `ref_idx`, `detalle` cifrado, `kv`), `inventory`, `inventory_log` (`ref_idx`), `equipment`, `purchases` (`idem_idx`, `detalle`, `kv`), `daily_claims`, `art_metricas` con restricciones, índices, RLS de solo lectura propia, `revoke` y `on delete cascade`. Aceptación: aditiva e idempotente; `anon` sin acceso. Prueba: `tests/online/artefactos.spec.ts` (migración dos veces, RLS con 3 identidades).
- [x] 1.2 [M] Libro inmutable: trigger que bloquea `update`/`delete` salvo la cascada por borrado de cuenta. Aceptación: ni `service_role` modifica filas; borrar la cuenta limpia todo. Prueba: PGlite (intento de update/delete y borrado en cascada).
- [x] 1.3 [M] Función `art_comprar` (idempotencia, `for update`, validaciones, precio del catálogo). Aceptación: escenarios de `artifact-inventory`. Prueba: PGlite (compra, repetida, saldo, `max_stock`, permanente, inactivo).
- [x] 1.4 [M] Funciones `art_acreditar` (recibe `origen`, `ref_idx` y `detalle` ya cifrado; topes y unicidad), `art_bonificacion`, `art_equipar`, `art_consumir`, `art_devolver`, `art_conciliar`. Aceptación: escenarios de `artifact-wallet`. Prueba: PGlite (tope 400, racha, reintento, conciliación).
- [x] 1.5 [S] Semilla del catálogo de Fase 1 (cosméticos 1–9, `reparacion`, `radio`) con `on conflict do update`. Aceptación: precios y rarezas del diseño. Prueba: PGlite cuenta de filas y precios.
- [x] 1.6 [M] Tabla `story_run_items`, función `historia_iniciar` y nueva versión de `historia_registrar_fin` (premio, `qty_used`, devolución) en la misma transacción. Aceptación: cierre y premio atómicos; sin equipo = comportamiento anterior. Prueba: PGlite + `tests/unit/historia_servidor.spec.ts` actualizada.
- [x] 1.7 [S] Devolución al invalidar (`invalidar_en_curso` y partida abierta > ruta + 15 min). Aceptación: devuelve todo lo declarado una sola vez. Prueba: PGlite.

### 1.B Servidor (BS-dev-backend-online)
- [x] 1.8 [S] `src/engine/artefactos/catalogo_tipos.ts` y `equipo.ts` (límites por modo). Aceptación: ≤ 4 unidades, ≤ 2 por id, un poder por tipo. Prueba: `tests/unit/artefactos_equipo.spec.ts`.
- [x] 1.9 [M] `api/_lib/artefactos/` (`validar.ts`, `servicio.ts`, `almacen_supabase.ts`, `deps_reales.ts`) con `catalogo`, `inventario`, `saldo`. Aceptación: forma de respuesta del diseño; sin sesión 401. Prueba: `tests/unit/artefactos_servicio.spec.ts` con dobles.
- [x] 1.10 [M] Acciones `comprar`, `equipar`, `bonificacion`, `historial`, rechazo de claves desconocidas, límites (20/min usuario, 60/min IP hash) y errores estables. Aceptación: escenarios de `artifact-inventory`. Prueba: unitaria con dobles + `fase_artefactos.mjs` (QA).
- [x] 1.11 [S] `api/artefactos/[accion].ts` con `despachar`, rewrite opcional `/api/artefactos`. Aceptación: 9 funciones en total. Prueba: `tests/unit/api_rutas_vercel.spec.ts` y `api_imports_desplegables.spec.ts` (`.js` en importaciones).
- [x] 1.12 [M] Historia: `equipo` en `inicio` y `usos` en `fin` (validar, pasar al simulador, devolver `anclas`). Aceptación: escenarios de `artifact-story-items`. Prueba: `tests/unit/historia_servidor.spec.ts` ampliada.
- [x] 1.13 [M] Motor: `simular_ruta` acepta `equipo` y `usos` (Reparación, Radio con constantes de la Fase 0, existencias y enfriamiento). Aceptación: determinista, < 50 ms por ruta de 90 s. Prueba: `tests/unit/historia_motor.spec.ts` ampliada.
- [x] 1.14 [S] Recompensas de historia (conquista, estrellas, repetición) calculadas en `servicio.ts` y pasadas a la función SQL. Aceptación: importes del diseño. Prueba: unitaria `economia.spec.ts`.

### 1.C Cliente (BS-dev-frontend-online)
- [x] 1.15 [S] Tipos y cliente `artefactos_api.ts` con errores en español por código + `mock_artefactos_api.ts`. Aceptación: cubre todas las acciones. Prueba: unitaria con el simulado.
- [x] 1.16 [M] `ArtefactosPage` + `TiendaGrid` + `ItemCard` con filtros (categoría, modo, rareza, asequibles) y estados vacío/cargando/error. Aceptación: escenarios de `artifact-ui`. Prueba: E2E con API simulada. **Hecho** (`ArtefactosPage`, `ItemCard`; E2E `artefactos.spec.ts`).
- [x] 1.17 [M] Flujo de compra: confirmación, botón deshabilitado, `idem_key` por intento, `aria-live`, mensajes de error. Aceptación: respuesta perdida no cobra doble. Prueba: E2E con `page.route`. **Hecho** (`CompraDialog`; respuesta perdida probada con el reintento y la misma `idem_key`).
- [x] 1.18 [M] `InventarioPage` y equipar/desequipar por ranura. Aceptación: persiste tras recargar. Prueba: E2E. **Hecho** (`InventarioTab`; sin persistencia tras recargar porque el simulado vive en memoria: probado al cambiar de pestaña).
- [ ] 1.19 [M] `ItemPreview` 3D reutilizando `Fleet3D.tsx` (pintura, camuflaje) con respaldo 2D y liberación de recursos. Aceptación: ≥ 30 FPS en Chromium con WebGL. Prueba: E2E + medición `performance`. **Pendiente**: hoy icono 2D por categoría; falta el 3D con `Fleet3D`.
- [x] 1.20 [S] Botón `online-menu-artifacts`, chip de saldo y entrada desde la portada con sesión. Aceptación: oculto sin sesión. Prueba: E2E. **Hecho** en el menú online (la entrada desde la portada queda para la rama que rehace la portada).
- [ ] 1.21 [M] Aplicar cosméticos equipados a la flota 3D y a la escena de historia (`escena3d.ts`). Aceptación: sin cambios de reglas ni de rendimiento perceptible. Prueba: E2E (captura) y 14_historia sin regresión. **Pendiente**.
- [ ] 1.22 [M] `MiEquipo` antes de zarpar en `HistoriaApp.tsx` y atajos 1/2/3 en el HUD para los consumibles. Aceptación: límites del motor, «Sin artículos». Prueba: E2E (`14_historia` ampliado). **Parcial**: `EquipoSelector` en historia + botón Reparación (tecla E) y Radio equipado; faltan atajos 1/2/3 y «Mi equipo» en salas `artefactos`.
- [x] 1.23 [S] Bonificación diaria en la cabecera (reclamar, racha). Aceptación: una vez al día. Prueba: E2E. **Hecho** en la cabecera de la pestaña (reclamar, racha, ganadas hoy).
- [ ] 1.24 [S] Revisión `/ux-review` y accesibilidad (teclado, `reduced-motion`, 390 px). Aceptación: sin desborde ni errores de consola. Prueba: E2E nuevo `tests/e2e/artefactos_accesibilidad.spec.ts`. **Parcial**: teclado, 390 px y consola sin errores probados en `artefactos.spec.ts`; falta la revisión `/ux-review` formal y `artefactos_accesibilidad.spec.ts` dedicado.

### 1.D QA (BS-QA-e2e-online / BS-QA-seguridad-online)
- [x] 1.25 [M] Pruebas PGlite de RLS y funciones (BS-QA-seguridad-online): tres identidades + anon, escritura directa denegada. Aceptación: todo rechazado salvo lectura propia. Prueba: `tests/online/artefactos_rls.spec.ts`.
- [ ] 1.26 [M] `scripts/qa_real/fase_artefactos.mjs` (usuarios `qa_*`): compra, idempotencia, 20 compras concurrentes con saldo para 3, precio y `qty` hostiles, equipar ajeno, bonificación doble concurrente, limpieza. Aceptación: sin 500 ni saldo negativo. Prueba: el propio script.
- [ ] 1.27 [M] `fase_artefactos_historia.mjs`: `inicio` con equipo, usos legítimos, usos inventados, doble `fin`, devolución, premio único. Aceptación: ninguna doble recompensa ni doble devolución. Prueba: el script.
- [ ] 1.28 [M] Informe de seguridad de la Fase 1 (BS-QA-seguridad-online): fuzzing, enumeración, límites, SQL de las funciones, mapa a `ANALISIS_SEGURIDAD.md`. Aceptación: hallazgos clasificados con prueba reproducible. Prueba: `fase_artefactos_seguridad.mjs`.
- [ ] 1.29 [S] E2E flujo completo con sesión real en QA (BS-QA-e2e-online): conquistar, cobrar, comprar, equipar, zarpar. Aceptación: datos en base coinciden con la UI. Prueba: `ui_artefactos.mjs`.
- [ ] 1.30 [S] Requisito de salida: cerrar hallazgo 5 (Turnstile en registro) o decisión documentada del dueño. Aceptación: `ANTIBOT_REGISTRO` retirado o riesgo aceptado por escrito. Prueba: `fase_registro.mjs`.
- [ ] 1.31 [S] Actualizar `docs/online/CONTRATOS.md`, `docs/historia/DISENO.md` y `ANALISIS_SEGURIDAD.md` (BS-dev-backend-online). Aceptación: tablas, API y errores nuevos documentados. Prueba: revisión.

### 1.E Cifrado y trazabilidad (regla del dueño; módulo `api/_lib/cifrado/` lo entrega la coordinación)
- [x] 1.32 [S] Confirmar el contrato del módulo con la coordinación (formato del paquete `{v,kv,n,c}`, `proposito` libre con referencia, índice ciego) y fijar la lista de propósitos (`libro.detalle`, `compra.detalle`, `libro.ref`, `compra.idem`, `traza`) (BS-dev-backend-online). Aceptación: nota en `design.md` §10 con los propósitos. Prueba: revisión.
- [x] 1.33 [M] `api/_lib/artefactos/cripto.ts`: `sellar_detalle(user_id, tipo, datos)`, `abrir_detalle(...)`, `indice_ref(user_id, tipo, ref)`, `indice_idem(user_id, idem_key)` sobre el módulo (BS-dev-backend-online). Aceptación: determinista para índices, aleatorio para cifrado, sin dependencias nuevas. Prueba: `tests/unit/cifrado_artefactos.spec.ts`.
- [x] 1.34 [M] Conectar `comprar`, recompensas de historia y bonificación con `cripto.ts` (el servidor pasa `ref_idx`/`detalle` a las RPC; la base no recibe referencias en claro) (BS-dev-backend-online). Aceptación: ninguna columna de la base contiene la referencia original. Prueba: PGlite inspecciona filas.
- [x] 1.35 [S] Variable `CIFRADO_MAESTRA`: validación al arrancar (falla cerrada), valores distintos QA/producción, documentada en `docs/online/SETUP.md` (BS-dev-backend-online). Aceptación: sin clave, las acciones de artefactos responden error genérico y no escriben. Prueba: unitaria.
- [ ] 1.36 [M] Registros y Sentry: usar `seudonimo_usuario`, ampliar el scrub de Sentry para lo nuevo sin tocar lo existente (BS-dev-backend-online). Aceptación: ningún registro con id real, saldo, importe o referencia. Prueba: unitaria que captura los registros de un flujo completo.
- [x] 1.37 [M] Pruebas del cifrado (BS-QA-seguridad-online): ida y vuelta, nonce único, paquete copiado a otro usuario o propósito no descifra, etiqueta alterada, rotación `kv`. Aceptación: todos los casos del spec `artifact-crypto`. Prueba: `tests/online/cifrado_artefactos.spec.ts`.
- [x] 1.38 [S] Prueba de repositorio sin datos sensibles (uuid reales, correos, secretos, importes) en código y fixtures (BS-QA-seguridad-online). Aceptación: pasa en CI. Prueba: `tests/unit/sin_datos_sensibles.spec.ts`.
- [ ] 1.39 [S] Documento de gestión de la clave maestra: generación, almacenamiento, rotación, copia de seguridad y qué NO cubre (BS-dev-backend-online). Aceptación: pasos ejecutables por el dueño. Prueba: revisión.
- [ ] 1.40 [S] No regresión: la suite existente (255) en verde y comprobación de que ninguna tabla existente cambió de forma ni de datos (BS-QA-e2e-online). Aceptación: sin diferencias en `salas`, `chat`, `ranking`, `historia`. Prueba: suite completa + comparación del esquema.
- [ ] 1.41 [S] QA real: copiar a mano un paquete cifrado entre dos usuarios `qa_*` y verificar que no se descifra; revisar respuestas y registros (BS-QA-seguridad-online). Aceptación: ningún dato sensible visible. Prueba: ampliación de `fase_artefactos_seguridad.mjs`.

Criterio de salida de la Fase 1: compra idempotente y sin doble gasto probada en concurrencia real; RLS verificada; historia con equipo validada por reejecución; campos sensibles cifrados y verificados (1.32–1.41); suite existente (255) en verde; E2E móvil 390 px; QA de seguridad sin hallazgos Alto/Medio abiertos.

## 2. Poderes elementales y Escudo en historia · esfuerzo M

- [ ] 2.1 [M] `src/engine/artefactos/elementos.ts`: fuego, hielo, rayo, corrosión puros con los números de `design.md` (BS-dev-frontend-online). Aceptación: determinista, tope del jefe. Prueba: `tests/unit/artefactos_elementos.spec.ts`.
- [ ] 2.2 [M] Integración en `simular_ruta` (efectos por paso `dt_s`, escudo de 2 impactos, un poder de cada tipo por ruta). Aceptación: reejecución del servidor coincide con el cliente; < 50 ms. Prueba: `historia_motor.spec.ts` ampliada.
- [ ] 2.3 [S] Semilla de catálogo (10–13, 16) en nueva migración `0012_artefactos_poderes.sql` (BS-dev-backend-online). Aceptación: precios del diseño. Prueba: PGlite.
- [ ] 2.4 [M] Efectos visuales en `escena3d.ts`/`escena2d.ts` y apuntado del rayo y la corrosión (BS-dev-frontend-online). Aceptación: legible, sin bajar de 30 FPS, `reduced-motion`. Prueba: E2E + medición.
- [ ] 2.5 [S] Simulación de balance: rutas niveles 1–3 con y sin poderes, tasa de victoria (BS-dev-backend-online, script en `scripts/`). Aceptación: ningún poder sube la victoria > 25 puntos porcentuales ni hace trivial el nivel 3. Prueba: informe de la simulación.
- [ ] 2.6 [S] QA real de usos de poderes inválidos (BS-QA-seguridad-online). Aceptación: 422 sin devolver el equipo. Prueba: ampliación de `fase_artefactos_historia.mjs`.
- [ ] 2.7 [S] E2E de usar cada poder con el teclado y táctil (BS-QA-e2e-online). Aceptación: sin errores de consola. Prueba: `tests/e2e/artefactos_poderes.spec.ts`.

Criterio de salida: cada poder determinista y validado por reejecución; balance dentro de los márgenes; sin regresión de FPS.

## 3. Artículos de partida: salas «artefactos», Desvío, práctica contra computadora · esfuerzo L

- [ ] 3.1 [S] `src/engine/artefactos/desvio.ts` puro con `rng` inyectado, ráfagas incluidas (BS-dev-backend-online). Aceptación: reglas del diseño §7. Prueba: `tests/unit/artefactos_desvio.spec.ts` (vacía, buque, repetida, sin candidatas, ráfaga, uniformidad con 10 000 muestras).
- [ ] 3.2 [M] Migración `0013_artefactos_salas.sql`: `rooms.rules`, `room_shots.deflected`, `match_results.rules`, `room_loadouts`, filtro de ranking `clasica` (BS-dev-backend-online). Aceptación: salas previas quedan `clasica`; ranking sin cambios. Prueba: PGlite + `ranking_api.spec.ts` sin regresión.
- [ ] 3.3 [M] Nueva `rooms_save` con `new_loadouts`, `item_events`, descuento/devolución y premios; `expire_rooms` devuelve artículos de salas no empezadas (BS-dev-backend-online). Aceptación: atómico y reversible; no se descuenta dos veces. Prueba: PGlite (`salas.spec.ts` ampliado, reversión por `rev`).
- [ ] 3.4 [M] `room_state.ts`: `rules` en `create_room`; `submit_fleet` valida `item`; evento `loadout_declared`. Aceptación: `items_not_allowed` en clásicas. Prueba: `tests/online/salas.spec.ts`.
- [ ] 3.5 [M] `shoot` con Desvío en la transición pura y `room_shots.deflected`; `view_for_player` sin fuga. Aceptación: evento con `deflected: true`, sin flota. Prueba: `salas.spec.ts` + prueba de fuga (revisar cada respuesta y evento).
- [ ] 3.6 [S] `servicio.ts`/`deps_reales.ts`: `rules` en `create` y `challenge`, `item` en `ready`, `rules` y `loadouts` en `state`; contrato actualizado. Aceptación: forma del diseño. Prueba: `tests/online/salas_api.spec.ts`.
- [ ] 3.7 [M] Recompensas online (`online_victoria/derrota/artefactos`) con topes por día y por pareja en `rooms_save` (BS-dev-backend-online). Aceptación: ≥ 5 disparos, 10/día, 3 por rival. Prueba: PGlite.
- [ ] 3.8 [M] Cliente: selector de regla al crear sala y reto a amigo; regla visible al invitado (BS-dev-frontend-online). Aceptación: por defecto `clasica`. Prueba: E2E `online_salas`.
- [ ] 3.9 [M] `MiEquipo` en `OnlineRoom.tsx` antes de `ready` (solo `artefactos`) y panel con el artículo de cada jugador (BS-dev-frontend-online). Aceptación: ambos lo ven antes del primer disparo. Prueba: E2E dos navegadores.
- [ ] 3.10 [M] Evento `shot_resolved` con `deflected` en `room_events.ts`/`state_adapter.ts`: animación y texto «¡Desvío! Cayó en X'» (BS-dev-frontend-online). Aceptación: ambos ven el mismo resultado; la casilla apuntada sigue libre. Prueba: E2E + unitaria del adaptador.
- [ ] 3.11 [M] Motor local: `options.practice_items` en `game.ts`, Desvío contra la IA y ráfagas; bandera `practice` en bitácora y exclusión de `learning.ts`/`memory.ts` (BS-dev-frontend-online). Aceptación: la IA no aprende de partidas de práctica. Prueba: `tests/unit` del motor + E2E contra computadora.
- [ ] 3.12 [S] Historial aparte de partidas «artefactos» (BS-dev-frontend-online). Aceptación: no aparecen en «Mi récord». Prueba: E2E.
- [ ] 3.13 [M] QA de seguridad: fuga de flota con Desvío (muestreo de 200 disparos), `ready` con artículo ajeno/duplicado, concurrencia de `ready` en dos salas con 1 unidad, rematch (BS-QA-seguridad-online). Aceptación: sin fuga ni doble descuento. Prueba: `fase_artefactos_salas_seguridad.mjs`.
- [ ] 3.14 [M] QA real con 2 usuarios (máx. 10 partidas reales): partida «artefactos» completa y una «clásica» (BS-QA-e2e-online). Aceptación: ranking solo cuenta la clásica. Prueba: `scripts/qa_real/fase_artefactos_salas.mjs`.

Criterio de salida: Desvío sin fuga de flota; `rooms_save` atómico con reversión; ranking intacto con clásicas; dos navegadores en verde; la suite existente sin regresión.

## 4. Recargas (carrito de Anclas con dinero real) · esfuerzo L

Precondiciones: decisión del dueño sobre país, moneda y pasarela (preguntas 8–10); términos y política de privacidad redactados y revisados por un abogado; Fases 1–3 estables. Todas las tareas usan la pasarela en **modo de pruebas**.

- [ ] 4.1 [S] Decisión de pasarela y país de cobro; documentar en `design.md` §13 (diseño). Aceptación: pasarela, moneda, impuestos y comisiones confirmados por el dueño con datos vigentes. Prueba: revisión.
- [ ] 4.2 [S] Redactar Términos de recarga, Política de privacidad y Política de reembolsos y revisarlos con un abogado (dueño). Aceptación: versiones numeradas y publicadas en la app. Prueba: revisión legal.
- [ ] 4.3 [M] Migración `0014_recargas.sql`: `recarga_paquetes`, `recarga_pedidos`, `recarga_eventos`, `terminos_aceptados`, `wallets.deuda`, RLS de solo lectura propia (BS-dev-backend-online). Aceptación: aditiva; sin escritura de cliente. Prueba: PGlite (RLS con 3 identidades).
- [ ] 4.4 [M] Funciones `art_recargar` (acreditación atómica e idempotente), `art_revertir_recarga` (reembolso/contracargo con deuda) y `art_aceptar_terminos` (BS-dev-backend-online). Aceptación: escenarios de `artifact-recharge`. Prueba: PGlite (doble llamada, saldo insuficiente, deuda).
- [ ] 4.5 [M] Puerto `pasarela` (`crear_pedido`, `verificar_pago`, `reembolsar`) y adaptador de la pasarela elegida con doble de pruebas (BS-dev-backend-online). Aceptación: cambiar de proveedor no toca el libro. Prueba: `tests/unit/pasarela_doble.spec.ts`.
- [ ] 4.6 [M] Acciones `recargas`, `recarga_crear`, `recarga_estado`, `recibos` con términos, límites (3/día, US$ 50/día, US$ 200/mes, antigüedad 24 h, expiración 60 min) y cifrado del detalle (BS-dev-backend-online). Aceptación: importes solo del servidor. Prueba: unitaria con dobles.
- [ ] 4.7 [M] Acción `webhook`: firma, consulta a la API de la pasarela, comparación de importe/moneda/referencia, deduplicación por `evento_idx`, respuesta 200 ante duplicados (BS-dev-backend-online). Aceptación: solo pasa a `pagado` si todo coincide. Prueba: unitaria con firmas válidas, inválidas, repetidas, fuera de orden y alteradas.
- [ ] 4.8 [S] Acción `conciliar` con `CRON_SECRET` y entrada de Vercel Cron diaria en `vercel.json` (BS-dev-backend-online). Aceptación: acredita pagos perdidos y alerta diferencias; 401 sin secreto. Prueba: unitaria + `tests/unit/api_rutas_vercel.spec.ts`.
- [ ] 4.9 [S] Contracargos y reembolsos: eventos de la pasarela → `art_revertir_recarga`, bloqueo tras 2 contracargos (BS-dev-backend-online). Aceptación: escenarios de saldo suficiente e insuficiente. Prueba: PGlite + unitaria.
- [ ] 4.10 [M] Pantalla «Recargar» (paquetes, resumen, aceptación de términos con declaración de edad, botón «Pagar» que redirige) (BS-dev-frontend-online). Aceptación: sin datos de tarjeta en nuestro dominio; móvil 390 px. Prueba: E2E con API simulada.
- [ ] 4.11 [M] Retorno desde la pasarela: pantalla de estado que consulta `recarga_estado` hasta `pagado`/`fallido` con `aria-live` y sin acreditar por el cliente (BS-dev-frontend-online). Aceptación: sin doble acreditación al recargar la página. Prueba: E2E con `page.route`.
- [ ] 4.12 [S] Historial de recargas y recibos en la app (BS-dev-frontend-online). Aceptación: estados y referencias cortas. Prueba: E2E.
- [ ] 4.13 [S] Mensajes de deuda y bloqueo («Tu cuenta tiene un saldo pendiente…») (BS-dev-frontend-online). Aceptación: texto claro y accionable. Prueba: E2E.
- [ ] 4.14 [M] QA con la pasarela en modo de pruebas: pago, rechazo, pedido expirado, doble clic, webhook duplicado y fuera de orden (BS-QA-e2e-online). Aceptación: un solo abono por pago. Prueba: `scripts/qa_real/fase_recargas.mjs` (claves de prueba).
- [ ] 4.15 [M] QA de seguridad: firma falsificada, importe/moneda alterados, pedido ajeno, enumeración de pedidos, fuga de secretos en el paquete y registros, límites (BS-QA-seguridad-online). Aceptación: sin hallazgos Alto/Medio. Prueba: `fase_recargas_seguridad.mjs`.
- [ ] 4.16 [S] Prueba de contracargo simulado y de conciliación tras apagar el webhook (BS-QA-seguridad-online). Aceptación: sin diferencias tras conciliar. Prueba: script.
- [ ] 4.17 [S] Variables `PASARELA_SECRET`, `PASARELA_WEBHOOK_SECRET`, `CRON_SECRET` documentadas, QA con claves de prueba y producción con claves reales (BS-dev-backend-online). Aceptación: ninguna en el repositorio ni el navegador. Prueba: `sin_datos_sensibles.spec.ts`.
- [ ] 4.18 [S] Actualizar `CONTRATOS.md`, `ANALISIS_SEGURIDAD.md` y política de reembolsos; decisión de pasar a producción (dueño). Aceptación: documento firmado. Prueba: revisión.

### Estado de la Fase 4 (rama `feature/artefactos-fase4-recargas`, implementación con pasarelas SIMULADAS)
Hecho y probado (evidencia: `npx tsc -b --noEmit` limpio; `tests/online/recargas.spec.ts` + `recargas_ves.spec.ts` 46 pruebas PGlite; `tests/unit/recargas_unidad.spec.ts` 27; `tests/e2e/recargas.spec.ts` 19 con `PW_PORT=5521 --workers=2`):
- [x] 4.2 borradores legales en `docs/legal/` (SIN revisión de abogado: pendiente del dueño).
- [x] 4.3 migración `0015_recargas.sql` (no 0014) con RLS; deuda como saldo cifrado negativo en vez de `wallets.deuda`. Sin aplicar en Supabase.
- [x] 4.4 abono y reversos atómicos e idempotentes (funciones `rec_pagar`, `rec_revertir`, mismo libro con origen `compra`).
- [x] 4.5 puerto de pasarela común + Stripe y PayPal (fetch) + simulada. 4.6 acciones con límites y cifrado. 4.7 webhooks firmados + consulta + dedupe. 4.8 conciliación con `CRON_SECRET` y cron diario en `vercel.json`. 4.9 reembolsos/contracargos y bloqueo tras 2.
- [x] 4.10 a 4.13 pantalla «Recargar», retorno con `?recarga=`, historial y mensajes de deuda (E2E contra el simulado, 390 px).
- [x] Ampliación en bolívares: tasa, cotización bloqueada, referencia única, confirmación protegida, interfaz `verificador_bancario`, límites estrictos, UI, docs.
- [x] 4.17 variables documentadas en `.env.example` y `RECARGAS_ACTIVACION.md` (nombres reales: `STRIPE_*`, `PAYPAL_*`, no `PASARELA_*`).
Pendiente / NO probado:
- [ ] 4.1, 4.14, 4.15, 4.16, 4.18: decisión del dueño y QA contra Stripe/PayPal reales en modo de pruebas (no se pudo; formas de respuesta tomadas de la documentación pública), QA de seguridad independiente.
- [ ] Comprobar en Vercel que `bodyParser: false` en `[accion].ts` conserva el cuerpo crudo y no rompe las demás acciones.
- [ ] Sin límite por hash de IP; conciliación de PayPal sin listado en la pasarela (solo pedidos conocidos); disputa ganada tras contracargo solo genera alerta manual; Google Pay solo vía Checkout de Stripe (SDK de PayPal no integrado); sin integración bancaria real para bolívares.

Criterio de salida de la Fase 4: todos los escenarios de `artifact-recharge` en verde con la pasarela en modo de pruebas; conciliación diaria sin diferencias durante una semana de pruebas; documentos legales revisados por un abogado; informe de seguridad sin hallazgos Alto/Medio; decisión del dueño de pasar a producción.

## 5. Eventos, rotación y logros · esfuerzo M

- [ ] 5.1 [M] Rotación de tienda y artículos de temporada con `available_from/until` y sección «Esta semana» (backend + frontend). Aceptación: un artículo caducado no se compra ni aparece. Prueba: PGlite + E2E.
- [ ] 5.2 [M] Logros (catálogo fijo, recompensa única) y vista (backend + frontend). Aceptación: una vez por logro. Prueba: PGlite + E2E.
- [ ] 5.3 [M] Panel de salud de la economía (vistas SQL sobre `art_metricas`) y alertas. Aceptación: emitidos/gastados, saldo mediano. Prueba: consulta documentada.
- [ ] 5.4 [M] Ajuste de precios con datos reales y migración de ajuste (backend). Aceptación: ritmo objetivo dentro de ±25 %. Prueba: informe.
- [ ] 5.5 [M] Candidatos «Sonda» y «Señuelo» (diseño + spec; solo salas «artefactos») (diseño). Aceptación: spec con fuga de información analizada. Prueba: revisión de seguridad.

Criterio de salida: métricas estables 4 semanas; decisión de pagos tomada.

## Orden y paralelismo

1. **Fase 0** termina o expone sus constantes (0.1) antes de 1.13. Lo demás de Fase 1 no depende de ella.
2. Fase 1: 1.1 → (1.2, 1.3, 1.4, 1.5 en cadena corta) → 1.6, 1.7. En paralelo desde el día 1: 1.8 (motor/equipo) y la UI sobre el simulado (1.15–1.20, **BS-dev-frontend-online**); 1.25 arranca en cuanto exista 1.1 (**BS-QA-seguridad-online**); 1.24 y E2E con el simulado (**BS-QA-e2e-online**). 1.9–1.12 tras 1.3/1.4; 1.26–1.29 tras 1.10–1.12; 1.30 en paralelo (decisión del dueño); 1.31 al final.
3. Fase 2 puede empezar con 2.1 en cuanto exista 1.13 y solaparse con el diseño de Fase 3 (3.1 no depende de nada). 
4. Fase 3 (3.2–3.7) **no empieza hasta cerrar la Fase 1** (modifica `rooms_save`); 3.1 y 3.11 (motor local) sí pueden adelantarse.
5. Fase 4 (Recargas): 4.1 y 4.2 (decisión y textos legales) pueden empezar mucho antes, en paralelo a las Fases 2–3, porque dependen del dueño y del abogado; 4.3–4.9 tras cerrar la Fase 1 y poder solaparse con la Fase 3 (no tocan `rooms_save`); la puesta en producción espera a la decisión del dueño. Fase 5 tras 4 semanas de datos.
6. El módulo de cifrado (coordinación) debe estar disponible antes de 1.33; 1.32 se hace al recibirlo, y 1.1–1.4 pueden avanzar con columnas `detalle` y `ref_idx` ya definidas.
7. Un solo agente por migración a la vez (numeración `0011`, `0012`, `0013`, `0014`) para evitar choques; la rama de la Fase 0 no toca migraciones de artefactos.
