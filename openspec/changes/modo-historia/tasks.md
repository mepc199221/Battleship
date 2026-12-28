## 1. Diseño y datos (BS-dev-backend-online)

- [x] 1.1 Documento de diseño `docs/historia/DISENO.md`. Aceptación: reglas, datos, contrato y seguridad definidos. Prueba: revisión.
- [x] 1.2 Migración `0010_historia.sql` con RLS, restricciones, índice de una partida en curso y `historia_registrar_fin`. Aceptación: solo lectura propia; `anon` sin acceso. Prueba: `scripts/qa_real/fase_historia.mjs` (RLS).
- [x] 1.3 `api/historia/[accion].ts` con `inicio`, `fin` y `progreso`. Aceptación: contrato del diseño. Prueba: `tests/unit/historia_servidor.spec.ts` y `fase_historia.mjs` (30/30 en QA).

## 2. Motor (BS-dev-frontend-online)

- [x] 2.1 Motor determinista `src/engine/historia/` con `simular_ruta`. Aceptación: misma entrada, mismo resultado; < 50 ms por ruta de 90 s. Prueba: `tests/unit/historia_motor.spec.ts`.
- [x] 2.2 Importaciones con `.js` para Node ESM. Aceptación: la función carga en Vercel. Prueba: `fase_historia.mjs` en QA.

## 3. Cliente (BS-dev-frontend-online)

- [x] 3.1 Escena 3D, vista 2D de respaldo y efectos. Aceptación: dibuja el canvas y libera recursos. Prueba: `tests/e2e/14_historia.spec.ts`.
- [x] 3.2 HUD con timeline, casco, puntos y pantalla final. Aceptación: scenarios de `story-client`. Prueba: `14_historia.spec.ts`.
- [x] 3.3 Selector de país, conquistados en el mapa y entrada desde portada y menú. Aceptación: ver país y nivel. Prueba: `14_historia.spec.ts`.
- [x] 3.4 Guardado con la sesión del navegador. Aceptación: ruta completada abierta en frío queda en `story_progress`. Prueba: `tests/unit/historia_api.spec.ts` y `scripts/qa_real/ui_historia.mjs`.

## 4. QA de seguridad (BS-QA-seguridad-online)

- [x] 4.1 Auditoría del backend de historia: RLS, `service_role`, fuzzing de `fin` (tipos, NaN, números enormes, JSON profundo), fuga de la semilla, enumeración de partidas, límites de ritmo y de tamaño, y SQL de la función `historia_registrar_fin`. Aceptación: informe con hallazgos clasificados y prueba que reproduce cada uno. Prueba: `scripts/qa_real/fase_historia_seguridad.mjs`.
- [ ] 4.2 Carrera en `inicio` (peticiones concurrentes) y cierre concurrente de la misma partida. Aceptación: ninguna respuesta 500 ni doble conquista. Prueba: script de concurrencia en QA (`scripts/qa_real/fase_historia_seguridad.mjs`, secciones 7 y 10). Estado: prueba hecha; sin doble conquista, pero `inicio` concurrente da 500 hasta cerrar 6.1, por eso queda abierta.

## 5. QA funcional (BS-QA-e2e-online)

- [ ] 5.1 Flujo completo con sesión real en QA con navegador: conquistar 2 países de niveles distintos, mejorar un récord, reintentar tras derrota y recargar viendo las conquistas. Aceptación: datos en `story_progress` coinciden con lo visto. Prueba: ampliación de `scripts/qa_real/ui_historia.mjs`.
- [x] 5.2 Regresión móvil 390 px y teclado: jugar solo con teclado (Espacio/flechas), foco, `prefers-reduced-motion` y sonido silenciado. Aceptación: sin desborde, sin errores de consola. Prueba: E2E nuevo.
- [x] 5.3 Sesión caducada: con token vencido el modo sigue en local con aviso. Aceptación: aviso visible y sin errores. Prueba: E2E con `page.route` devolviendo 401.

## 6. Pulido (BS-dev-backend-online / BS-dev-frontend-online)

- [x] 6.1 Error limpio (409) en vez de 500 cuando `inicio` choca con el índice único. Aceptación: dos `inicio` simultáneos dan 200 y 409 o 200 y 200 sin 500. Prueba: 4.2.
- [x] 6.2 Duración máxima de una partida abierta (cierre automático como `invalida`). Aceptación: una partida abierta más de 15 minutos se rechaza. Prueba: unitaria.
- [x] 6.3 Medir FPS y memoria de la escena 3D (Chromium con WebGL) y ajustar partículas si baja de 30 FPS. Aceptación: ≥ 30 FPS medido en la ruta del nivel 3. Prueba: medición con `performance` en E2E.
- [x] 6.4 Mensaje claro cuando el token caducó («Inicia sesión de nuevo para guardar») en lugar del aviso genérico de servidor. Aceptación: texto correcto en 401. Prueba: 5.3.
- [x] 6.5 JSON inválido (truncado, `NaN`, `Infinity`, binario) con token válido da 400 `invalid_request` y no 500 (`crear_handler` lee el cuerpo en try/catch). Prueba: unitaria.
- [x] 6.6 Token válido de un usuario borrado (FK 23503) da 401 sin detalles en `inicio`. Detección de 23505/23503 robusta (`code`, `message`, `details`). Prueba: unitaria.
- [x] 6.7 Una derrota legítima ya no da 422: el tiempo real debe ser ≥ 80 % del tiempo SIMULADO (`duracion_ms` del motor), no de la ruta; la derrota queda `derrota` y no conquista. Prueba: unitaria (derrota a 10 s con 9 s reales ok; con 1 s inválida; victoria antes del 80 % inválida).
- [x] 6.8 Victorias legítimas en Japón (nivel 3) daban 422 si el jefe caía después de ruta + 5 s (≈ 8 % de semillas con el piloto; el motor concede 25 s de prórroga). Margen de tiempos y de duración subido a la prórroga del motor. Prueba: unitaria.
- [x] 6.9 La barra espaciadora activa el botón enfocado (Pausa, Reintentar...) y solo dispara cuando el foco no está en un botón, enlace o campo. Aceptación: Espacio sobre «Pausa» la activa. Prueba: `15_historia_accesibilidad.spec.ts` y `18_historia_pulido_visual.spec.ts`.
- [x] 6.10 Al zarpar el foco pasa a la escena (con `aria-label`); el diálogo final atrapa el foco (Tab y Mayús+Tab dan la vuelta) y Esc vuelve al mapa dejando el foco en el selector. Prueba: `18_historia_pulido_visual.spec.ts`.
- [x] 6.11 Mientras `fin` está en vuelo la pantalla final dice «Guardando el resultado…» (nunca «Resultado sin guardar.»); 401 en `inicio` usa el mensaje de 6.4. Prueba: `18_historia_pulido_visual.spec.ts` (registra todos los textos que toma el estado).
- [x] 6.12 Pulido visual: sin panel de voz en el modo historia (el interruptor de sonido pasa a la cabecera) y cabecera compacta, para que HUD y escena entren en 1440x900 y 390x844; pantalla final con fondo opaco, scroll interno y botones siempre visibles; barco con contraste y halo; casco vacío legible; leyenda del timeline (oleada, jefe) y marcas más gruesas; derrota en rojo con estrellas vacías visibles; marca y leyenda de «conquistado» en el mapa. Prueba: `18_historia_pulido_visual.spec.ts`.

## 7. Controles (online-frontend-BS-dev)

- [x] 7.1 El disparo nace en el cañón del barco (carril actual o transición) y un proyectil con rayo visible viaja hasta el punto de impacto, donde se dibuja el impacto al llegar; sigue al barco si se mueve. Ambas vistas (3D y 2D). Aceptación: el origen coincide con `pantalla_barco(x_barco)` en cada carril y en pleno cambio. Prueba: `19_historia_controles.spec.ts` (gancho `ultimo_disparo`).
- [x] 7.2 Mover el barco: botones grandes y táctiles (sin repetición al mantener pulsado), deslizar sobre la escena con puntero (> 40 px cambia un carril; un toque corto sigue disparando; `touch-action: pan-y`), teclado (flechas, A/D; Espacio/Enter disparan a lo que hay bajo la mira o al más cercano) y ayuda «Desliza · ← → · Voz» que se oculta tras la primera partida. La simulación y los eventos `carriles` no cambian. Prueba: `19_historia_controles.spec.ts`.
- [x] 7.3 Control por voz opcional y apagado por defecto (botón «🎤 Voz» con `aria-pressed`, `es-419`, micrófono solo al activarlo): analizador puro `ordenes_voz.ts`, disparos como eventos normales con la recarga de 0,35 s, última orden con `aria-live`, aviso sin soporte, ayuda plegable y micrófono apagado al terminar la ruta y al salir. Prueba: `19_historia_controles.spec.ts`.
- [x] 7.4 Pruebas: unitarias del analizador (`tests/unit/historia_ordenes_voz.spec.ts`) y E2E con `SpeechRecognition` simulado, gestos de puntero, teclado, botones, origen del efecto, apagado del micrófono y 390 px.

## 8. Campaña: desbloqueo país por país (BS-dev-backend-online)

- [x] 8.1 Módulo puro `src/engine/historia/campana.ts`: orden determinista (nivel y luego `name_es`), desbloqueo (3 iniciales + 2 por conquista, conquistados siempre abiertos) y puntos/estrellas totales. Prueba: `historia_campana.spec.ts`.
- [x] 8.2 Servidor: `inicio` rechaza un país bloqueado (403 `country_locked`); `progreso` añade `desbloqueados`, `siguientes`, `puntos_totales`, `estrellas_totales`, `conquistados_total`; `fin` añade `puntos_totales` y `desbloqueados_nuevos`. Prueba: `historia_servidor.spec.ts`.
- [x] 8.3 `scripts/qa_real/fase_historia.mjs` comprueba el 403 de un país bloqueado, la apertura de 2 países y los puntos tras conquistar. Solo QA (`node --check` hecho; no ejecutado: aún no desplegado).
- [x] 8.4 Interfaz de la campaña (`campana.ts`): candado en el selector y el mapa, sin poder zarpar con países bloqueados; abiertos y conquistados distinguibles; totales (puntos, estrellas, «Conquistados N de M»); «¡Nuevo país desbloqueado!» con los nombres de `desbloqueados_nuevos`; sin sesión, desbloqueo calculado en el cliente con el progreso de la pestaña (no se guarda); 403 `country_locked` vuelve al mapa con mensaje. Gancho de pruebas fuera de producción `?historia_desbloquear=todos`. Las pruebas y los scripts de QA usan los 3 iniciales (Afghanistan, Albania, Angola) o siembran el desbloqueo. Prueba: `20_historia_campana.spec.ts`.

## 9. Ranking global (BS-dev-backend-online)

- [x] 9.1 `GET /api/historia/ranking` (acción `ranking` en `api/historia/[accion].ts`) y migración aditiva `0011_ranking_historia.sql` (`historia_ranking`, solo `service_role`): top 20 por puntos totales de campaña, `me` aunque esté fuera del top, sin `user_id`. Documentado en `docs/historia/DISENO.md` y `docs/online/CONTRATOS.md`. Pruebas: `tests/unit/historia_ranking.spec.ts` (handler) y `tests/online/ranking_historia.spec.ts` (PGlite: orden, desempates, top 20, sin conquistas, derrotas no suman, permisos). QA real: sección «Ranking global» de `scripts/qa_real/fase_historia.mjs` (solo `node --check`; migración sin aplicar).
## 9. Entrada, registro y rankings (online-frontend-BS-dev)

- [x] 9.2 Modo historia solo en la portada: se quita del menú de modos (`ModeMenu`) y `home-start-historia` pasa a tarjeta destacada con «Regístrate para guardar tu progreso»; salir del modo historia devuelve a la portada. Las pruebas E2E (`14`–`20`) y `scripts/qa_real/*.mjs` entran con `home-start-historia` (en pruebas con `&inicio=on`). Prueba: `21_rankings_entrada_historia.spec.ts`.
- [x] 9.3 Registro para guardar: aviso `historia-aviso-registro` + botón `historia-login` en el selector, y «Tu resultado NO se guardó…» + `historia-fin-login` en el diálogo final (sin sesión). El acceso online se abre con una intención en `App.tsx` (`online_intent`) y `OnlineApp` avisa con `on_signed_in`; al iniciar sesión o cancelar se vuelve al modo historia. Sin el interruptor online no hay botón (solo el aviso).
- [x] 9.4 Dos rankings: `RankingPage` con pestañas «Entre amigos» y «Global» (`RankingGlobal.tsx`, `obtener_ranking_global()` sobre `GET /api/historia/ranking`), dobles en `mock_ranking_api.ts`, `sim_backend.ts` y el banco `friends/harness.tsx`; enlaces «Ver ranking global» en el selector y el diálogo final. Prueba: `21_rankings_entrada_historia.spec.ts`.
## 10. Recompensas: Reparación y Radio (BS-dev-backend-online)

- [x] 10.1 Generador de cajas determinista con sub-generador independiente (nivel 1: ninguna; 2: 1+1; 3: 2+2; separación ≥ 12 s, ninguna en los 6 primeros s ni llegando en los últimos 25 s). Aceptación: el calendario de obstáculos no cambia. Prueba: `historia_recompensas.spec.ts` (huella de rutas antiguas, 300 semillas).
- [x] 10.2 Recogida por carril, Reparación (+1, tope 5) y bodega de Radio (tope 2); cajas visibles y eventos en el motor. Prueba: `historia_recompensas.spec.ts`.
- [x] 10.3 Uso del Radio (`usos`, 4 misiles × 2 de daño, reparto determinista, enfriamiento 1,5 s, sin puntos de precisión). Prueba: `historia_recompensas.spec.ts`.
- [x] 10.4 Servidor: `fin` acepta `usos` (400 forma, 422 tiempos/uso imposible, compatibilidad sin `usos`, sin migración). Prueba: `historia_servidor.spec.ts` (bloque «usos del Radio»).
- [x] 10.5 Bot: recoge cajas y usa el Radio con ≥ 3 obstáculos. Balance medido con 200 semillas (ver DISENO.md); nivel 3 sube +5 % de vida (roca 9, barco 7, jefe 42) porque el bot pasaba del 95 %. Cambios en pruebas existentes: `vida_para` nivel 3 y `grabar` incluye `usos`.
- [x] 10.6 `scripts/qa_real/fase_historia_seguridad.mjs` con casos de `usos` (formas inválidas, demasiados, tiempos no crecientes, uso imposible → 422). Solo `node --check` (no ejecutado; nunca contra producción).
- [x] 10.7 Cliente: cajas dibujadas en 3D (`escena3d.ts`, cubo con símbolo) y 2D (`escena2d.ts`), recogida por carril, HUD con bodega de Radio (máx. 2) y casco, botón `historia-radio` + tecla R + voz «radio» (`ordenes_voz.ts`), ráfaga de 4 misiles cian con fogonazo, enfriamiento de 1,5 s visible (barra, texto y `aria-label`), avisos `aria-live`, `usos:[{t}]` en `fin` (`api.ts`, solo si hubo) y línea «Cajas» en el diálogo final. Símbolos propios (corazón con cruz, radio con antena): no dependen solo del color. Niveles 2 y 3 tienen cajas; el 1 no muestra bodega ni botón. Pruebas: `22_historia_recompensas_ui.spec.ts`, `historia_api.spec.ts`, `historia_ordenes_voz.spec.ts`.

## 11. Pantalla completa (online-frontend-BS-dev)

- [x] 11.1 Botón `historia-pantalla-completa` / `historia-salir-pantalla-completa` (en el mapa y en la ruta) sobre el contenedor persistente `historia-raiz` (no se vuelve a montar: la partida sigue al alternar, al terminar y al reintentar). Fullscreen API con prefijo `webkit`; respaldo CSS «pseudo pantalla completa» (`position: fixed`, `data-modo-pantalla="pseudo"`) si no existe o se rechaza (iPhone); Esc la cierra (en la real lo hace el navegador y la interfaz se sincroniza con `fullscreenchange`). Teléfono (puntero táctil y lado corto <= 600 px): intenta `screen.orientation.lock('landscape')` (errores ignorados) y muestra «Gira el teléfono» (descartable) si está en vertical. Layout: canvas ocupa todo, HUD compacto, safe-area insets, y en horizontal bajo los controles van sobre la escena en los bordes. Prueba: `23_historia_pantalla_completa.spec.ts`.
