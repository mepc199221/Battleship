Convenciones: cada tarea ≤ 2 h (S); el esfuerzo de cada fase (S ≤ 2 días, M 3–6 días, L > 6 días de una persona) suma sus tareas. Agentes: DEV-FE = BS-dev-frontend-online, DEV-BE = BS-dev-backend-online, QA-E2E = BS-QA-e2e-online, QA-SEG = BS-QA-seguridad-online. «Diseño» = BS-dev-diseno-idiomas. Ninguna fase se marca como hecha sin la suite existente en verde (`npm run typecheck`, unitarias y E2E).

## 0. Reglas desde ya, antes de escribir infraestructura (esfuerzo S, ≈ 0,5 día)

- [x] 0.1 Regla de equipo: **todo texto nuevo** (modo historia, artefactos, moneda, online) se escribe con clave `<area>.<pantalla>.<elemento>` en un objeto `textos` local al módulo (`const textos = { 'historia.fin.victoria_titulo': '…' } as const`) hasta que exista `src/i18n/`; la extracción posterior es mecánica. (Diseño) Aceptación: nota en `docs/idiomas/PROPUESTA.md` y aviso a los agentes del otro lote. Prueba: revisión.
- [ ] 0.2 Pedir al lote de artefactos/economía: ids estables de artículo (`articulo.<id>`), moneda por clave (`moneda.nombre_one|_other`, símbolo ⚓ aparte), la BD y la API guardan ids y cantidades, nunca nombres. (Diseño) Aceptación: confirmado por escrito por el dueño de ese lote. Prueba: revisión de su `design.md`.
- [x] 0.3 Congelar el orden de campaña: prueba que compara `orden_campana()` con la lista fija de 176 `name_en` (hash vigente `4a5a0f6f9aab`). (DEV-BE) Aceptación: cambiar el catálogo o el comparador rompe la prueba; opcional: constante `orden_campana_fijo` sin `localeCompare` (independiente de ICU). Prueba: `tests/unit/historia_campana.spec.ts`.
- [x] 0.4 Prueba que congela la independencia de sesión: cerrar sesión, iniciar sesión y borrar cuenta no tocan `battleship.idioma` (claves de `localStorage` antes/después). (QA-E2E) Aceptación: pasa hoy con una clave simulada y queda como guardia. Prueba: E2E nuevo `21_idioma_independencia.spec.ts` (se activa en 1.8).

> Estado: fases 0 y 1 implementadas en `feature/idiomas-fase0-1` (0.2, 1.4, 1.9 y 1.15 sin cerrar: ver notas al pie).

## 1. Fase 1 — Infraestructura y área piloto (esfuerzo M, ≈ 5 días; criterio de salida abajo)

### 1.A Recursos a prueba de prefijo (precondición; DEV-FE)
- [x] 1.1 `index.html`: `manifest`, `favicon`, `apple-touch-icon` con `%BASE_URL%`; verificar en el build de Vercel y en el local. Aceptación: `dist/index.html` apunta a `/manifest.webmanifest` en Vercel y a `./manifest.webmanifest` en local. Prueba: build con y sin `VERCEL=1`.
- [x] 1.2 `src/services/url_publica.ts` (`url_publica('demo/partida.mp4')` = `BASE_URL + ruta`) y uso en `DemoVideo`, `RetoClip`, `HomePage` (favicon) y `share.ts` (`CLIP_URL`). Aceptación: sin `./` relativos en `src/` (grep). Prueba: unitaria + `13_reto_clip.spec.ts` sigue en verde.
- [x] 1.3 Confirmar `BASE_URL` en `vite dev`, build local y Vercel; documentar en `design.md` si el dev server la normaliza a `/`. Aceptación: tabla de tres valores. Prueba: script de una línea en el informe.

### 1.B Núcleo de i18n (DEV-FE)
- [ ] 1.4 Spike de peso y tipado: medir gzip de `es`+`en` con 200 claves, y de i18next/react-intl con los mismos; ajustar la estimación de `design.md`. Aceptación: tabla de bytes reales. Prueba: `vite build` antes/después.
- [x] 1.5 `src/i18n/idiomas.ts` y `almacen.ts`: tipo `idioma`, `resolver_idioma({prefijo, guardado, navegador})` puro, lectura/escritura protegida de `battleship.idioma`. Aceptación: escenarios de `idioma-seleccion` (resolución). Prueba: `tests/unit/idioma_resolucion.spec.ts`.
- [x] 1.6 `src/i18n/traducir.ts`: marcadores `{param}`, plurales `_one/_other`, `Intl.PluralRules`, fallback a `es`; tipos que exigen `params` y rechazan claves inexistentes. Aceptación: `t('x')` sin params falla en compilación. Prueba: unitaria + `tsc`.
- [x] 1.7 `contexto.tsx` (`IdiomaProvider`, `useT`, `useIdioma`), `<html lang>` y `<title>`; `main.tsx` espera el diccionario antes de `createRoot`. Aceptación: cambiar idioma re-renderiza sin recargar. Prueba: unitaria de contexto.
- [x] 1.8 Selector `ES | EN` en `HomePage` y en ajustes/perfil (`aria-pressed`, etiquetas en su propio idioma, sin sesión). Aceptación: escenarios de selector. Prueba: E2E `21_idioma_independencia.spec.ts` (activa 0.4).
- [ ] 1.9 `src/i18n/formato.ts`: fecha, hora, porcentaje (`format_percent`), número y `Intl.Collator`; sustituir `format_date` y `BattleLog`. Aceptación: escenario de porcentaje y plurales. Prueba: `tests/unit/online_ranking_ui.spec.ts` actualizada.
- [x] 1.10 `scripts/i18n_check.mjs`: paridad, claves sin usar, claves huérfanas, literales españoles en JSX (aviso) y modo pseudo-localización `?idioma=pseudo` (solo dev/pruebas). Aceptación: informe por archivo; sale con error solo por paridad. Prueba: ejecutar en CI local.
- [x] 1.11 Prueba de paridad es/en (claves, plurales, marcadores). Aceptación: falla si falta o sobra una. Prueba: `tests/unit/i18n_paridad.spec.ts`.

### 1.C Rutas, Vercel y service worker (DEV-FE + DEV-BE para `vercel.json`)
- [x] 1.12 `src/i18n/rutas.ts` y `online_routes.ts`: prefijo opcional `(es|en)` en `parse_online_route`, `route_path` y `push_route` (conserva el prefijo y la query; sin prefijo en `base './'`). Aceptación: `/en/sala/ABC123` y `/sala/ABC123` dan la misma ruta. Prueba: ampliar `tests/unit/online_*` de rutas.
- [x] 1.13 `vercel.json`: rewrites explícitos (`/:lang(es|en)`, `/sala/:code`, `/invitar/:code` con prefijo) y `redirects` `/spa`, `/eng`; sin tocar CSP ni cabeceras. Aceptación: patrón verificado en un despliegue de vista previa. Prueba: `tests/unit/api_rutas_vercel.spec.ts` ampliada.
- [x] 1.14 Selector escribe el prefijo (`replaceState`) solo en web; `/spa`/`/eng` alcanzan la app. Aceptación: cambiar a EN deja la URL en `/en/…` sin recargar. Prueba: E2E.
- [ ] 1.15 Comprobar que el SW no necesita cambios en esta fase: navegar a `/en/` sin conexión devuelve el shell; no se cachean `/api/`. Aceptación: escenario «Sin conexión». Prueba: ampliar `19_actualizacion.spec.ts`.
- [x] 1.16 `scripts/verificar_actualizacion_pwa.mjs` parametrizado por prefijo (`/`, `/es/`, `/en/`) con servidor que imita los rewrites explícitos de Vercel y que falla si un recurso devuelve `text/html`. Aceptación: las 3 corridas pasan (aviso, «Actualizar», caché vieja borrada). Prueba: ejecución real (≈ 3 × unos minutos).
- [x] 1.17 `AvisoActualizacion` y `InstallButton` con claves (primer componente migrado). Aceptación: aviso en ambos idiomas. Prueba: `19_actualizacion.spec.ts` por idioma.

### 1.D Área piloto (DEV-FE, QA-E2E)
- [x] 1.18 Piloto: `HomePage`, `ModeMenu`, `AvisoActualizacion`, selector de idioma (≈ 60 claves). Aceptación: portada completa en EN, sin literales españoles. Prueba: `i18n_check` + E2E `10_inicio_generales_movil.spec.ts` en `en` a 390 px.
- [x] 1.19 Suite existente fija `es`: `addInitScript` global (`battleship.idioma = 'es'`) en `playwright.config.ts`/`helpers.ts`. Aceptación: 100 % de la suite actual en verde sin tocar textos. Prueba: `npm run test:e2e`.
- [x] 1.20 Pseudo-localización de la portada a 390 px: sin desbordes. Aceptación: capturas sin texto cortado. Prueba: E2E con `?idioma=pseudo`.

**Criterio de salida de la fase 1:** selector funcional sin sesión; resolución y persistencia probadas; `/es/…` y `/en/…` cargan sin recursos rotos; el aviso de actualización y la renovación de caché pasan la prueba real con `/`, `/es/` y `/en/`; portada traducida; suite actual en verde.

## 2. Fase 2 — Extracción masiva y errores por código (esfuerzo L, ≈ 12–15 días-dev; paralelizable en 3 carriles)

Orden dentro de la fase (un PR pequeño por área, fusionado tras estabilizar el lote de historia):

### 2.A Motor y datos (DEV-FE)
- [ ] 2.1 `engine/fleet.ts`, `board.ts`: buques por `ship_id`; `name_es` deprecado; claves `batalla.barco.<id>`. Aceptación: sin `name_es` en la interfaz. Prueba: `tests/unit/engine.spec.ts`.
- [ ] 2.2 `describe_player_shot`/`describe_enemy_shot`/`game.ts`/`versus.ts` devuelven `{clave, params}`; el `log` guarda eventos y se traduce al pintar. Aceptación: cambiar de idioma a mitad de partida traduce el registro. Prueba: unitaria + E2E.
- [ ] 2.3 `level_labels`/`level_descriptions`, avatares generales, `music_tracks` (títulos) por clave. Aceptación: claves `comun.nivel_*`. Prueba: `general_avatar.spec.ts`.
- [ ] 2.4 `nombre_pais(c, idioma)`, `aliases_es`/`aliases_en` (≈ 15–25), `memoria` heredada traducida al mostrar (`pais` es `name_es`). Aceptación: escenarios «Historia en inglés» y «Memoria heredada». Prueba: `memory.spec.ts`.
- [ ] 2.5 Selector de países de historia y portada ordenados con `Intl.Collator(idioma)` sobre el nombre visible; orden de campaña intacto. Aceptación: escenarios de orden. Prueba: `historia_campana.spec.ts` (0.3) + E2E `20_historia_campana.spec.ts` por idioma.

### 2.B Interfaz de batalla (DEV-FE)
- [ ] 2.6 `App.tsx`, `FleetPlacement`, `TacticalBoard`, `ArsenalPanel` (plural «disparo(s)»), `BattleLog`, `EndgameModal`, `TargetBriefing`, `WorldMap` (`aria-label`). ≈ 120 claves, 3 sub-PRs (≤ 2 h cada uno).
- [ ] 2.7 `GuidedTour` (≈ 36), `BitacoraPanel`, `VoiceHelp` (solo texto; ejemplos en fase 3), `VoiceControls`, `InstallButton`. Aceptación: sin literales (`i18n_check`).
- [ ] 2.8 `src/components/historia/` (`HistoriaApp`, `HistoriaJuego`, `HudHistoria`): coordinar con el dueño del lote historia. Aceptación: pantalla final y selector en EN. Prueba: `14_historia.spec.ts` y `15_historia_accesibilidad.spec.ts` en `en`.
- [ ] 2.9 Pluralización y parámetros: revisar los ≥ 6 sitios ad hoc y los textos con `${n}`; `t_plural`. Aceptación: escenario de plurales. Prueba: unitaria.

### 2.C Online (DEV-FE) y errores (DEV-BE)
- [ ] 2.10 Tabla única `error.<código>` en `es.ts`/`en.ts` con los 41 códigos de `codigos_error` + `unknown_error`, `invalid_code`, `not_in_battle`; migrar `rooms/errors.ts` y `auth/errors.ts` a ella. Aceptación: ningún `error.message` del servidor visible. Prueba: `api_errores_auth.spec.ts` + unitaria nueva.
- [ ] 2.11 API: añadir `detalle` opcional con parámetros máquina (`{campo}`) donde el mensaje lo usa (`Campo no válido: ${campo}`); `message` se conserva. Aceptación: contrato actualizado en `docs/online/CONTRATOS.md`. Prueba: `api_handler.spec.ts`.
- [ ] 2.12 Auth, perfil, amigos, invitaciones, salas, lobby, chat y ranking: ≈ 300 claves en 5 sub-PRs (auth/perfil, amigos/invitar, salas/lobby, sala/batalla/chat, ranking/historial). Aceptación: sin literales. Prueba: E2E online existentes + 1 por idioma.
- [ ] 2.13 Chat: los mensajes del rival se muestran tal cual; texto de sistema (aviso de reporte, límite de ritmo) por clave. Aceptación: un mensaje en francés llega sin tocar. Prueba: `online_chat.spec.ts`.
- [ ] 2.14 Turnstile con `language` del idioma activo (verificar en el widget; si no admite el cambio, se re-renderiza). Aceptación: reto en el idioma. Prueba: manual en QA real (sin gastar partidas).
- [ ] 2.15 `share.ts`: `mensaje_reto`, `mensaje_amistad` y título por clave; enlace de reto con prefijo del remitente. Aceptación: escenarios de compartir. Prueba: `13_reto_clip.spec.ts` por idioma.

### 2.D Calidad (QA-E2E, QA-SEG)
- [ ] 2.16 Pruebas E2E de los flujos principales por idioma (`en`): portada → elegir país → colocar → disparar → victoria; online con 2 navegadores (1 en `es`, 1 en `en`); historia: zarpar y terminar. Aceptación: verdes. Prueba: `22_idioma_flujos.spec.ts`.
- [ ] 2.17 Migrar aserciones por texto (≈ 116) a `data-testid` o a `es` fijo; mantener las que prueban precisamente la traducción. Aceptación: ninguna prueba depende del idioma del navegador. Prueba: suite completa.
- [ ] 2.18 Pseudo-localización de las 8 pantallas principales a 390 px: capturas sin desbordes ni textos sin traducir. Aceptación: informe con capturas. Prueba: `?idioma=pseudo`.
- [ ] 2.19 Revisión de privacidad: ninguna petición ni evento de Sentry lleva el idioma. Aceptación: informe. Prueba: interceptar `/api/*` y Sentry en E2E.
- [ ] 2.20 Pasar `i18n_check` de aviso a error en CI. Aceptación: un literal nuevo en JSX rompe el CI. Prueba: ejecución.

**Criterio de salida de la fase 2:** 0 literales españoles visibles en `src/` salvo excepciones documentadas; paridad de claves verde; errores solo por código; todas las pruebas existentes en verde; E2E por idioma verde; revisión QC de textos EN hecha por una persona (no solo traducción automática).

## 3. Fase 3 — Voz y narración en inglés (esfuerzo L, ≈ 7–9 días-dev; DEV-FE, QA-E2E)

- [ ] 3.1 Interfaz `gramatica_voz` y `gramatica_es.ts` extrayendo el léxico actual sin cambiar comportamiento. Aceptación: pruebas de voz en español sin cambios. Prueba: `voice_command_parser.spec.ts`, `voice_dialects.spec.ts`, `voice_placement_parser.spec.ts`.
- [ ] 3.2 `ordenes_voz.ts` (historia) por gramática. Aceptación: `historia_ordenes_voz.spec.ts` en verde.
- [ ] 3.3 `gramatica_en.ts` (batalla): verbos, números con homófonos, columnas (nombre de letra + NATO), buques, orientación, confirmar/cancelar, salva. Aceptación: escenarios de disparo/colocación/confirmación. Prueba: `voice_en.spec.ts` (≥ 60 frases).
- [ ] 3.4 `gramatica_en.ts` (historia): carriles, disparar a tipo de objeto, pausa/continuar. Prueba: `historia_ordenes_voz_en.spec.ts`.
- [ ] 3.5 Países por voz en EN (`name_en` + `aliases_en`). Prueba: unitaria.
- [ ] 3.6 `VOICE_LANG` derivado del idioma (`es-419`/`en-US`), reinicio al cambiar con micrófono activo. Prueba: E2E con `SpeechRecognition` simulado.
- [ ] 3.7 `VoiceHelp`: ejemplos por idioma y prueba que ejecuta cada ejemplo contra su analizador. Prueba: unitaria.
- [ ] 3.8 `voces_narrador.ts` y `radio_speech.ts`: `filtrar_voces(voces, idioma)`, `list_voices`, `speak(texto)`, claves de voz y silencio por idioma (migrar `battleship.voz_hq` a `…es`). Aceptación: escenarios del narrador. Prueba: `15_modo_narrativo.spec.ts` por idioma + unitaria de `voces_narrador`.
- [ ] 3.9 Frases habladas (37 llamadas `speak_es`) por clave `narrador.*`. Aceptación: `window.__battleship_spoken__` refleja el idioma. Prueba: E2E.
- [ ] 3.10 Prueba real con voz humana (acentos US, UK, hablante nativo de español): 30 órdenes por idioma, tasa de acierto anotada; ajustar léxico. Aceptación: ≥ 85 % en órdenes de disparo. Prueba: QA manual, informe.

**Criterio de salida de la fase 3:** juego completo por voz en inglés (disparo, colocación, confirmación, historia); narración con voz inglesa; pruebas de voz es/en en verde; informe de acierto.

## 4. Fase 4 — Medios y SEO (esfuerzo M–L, ≈ 5–8 días; DEV-FE, QA-E2E, apoyo de diseño)

Depende de la fase 2 (el metraje graba la interfaz real) y, para voz, de 3.8.
- [ ] 4.1 Guion EN (`docs/diseno/GUION_VIDEO_EN.md`) con los mismos tiempos de `video/plan_fijo.json`. Aceptación: frases ≤ duración de cada hueco. Prueba: revisión.
- [ ] 4.2 Rótulos y cierre de Remotion (`Intro`, `Partida`, `Cierre`) parametrizados por idioma. Aceptación: render sin texto español con `--idioma en`. Prueba: render de prueba.
- [ ] 4.3 Grabar el metraje con interfaz en inglés (`scripts/grabar_demo.mjs` con `battleship.idioma = en`). Aceptación: metraje limpio. Prueba: revisión visual.
- [ ] 4.4 Voz EN (`edge-tts`, p. ej. `en-US-GuyNeural`; mismo aviso de uso que la de español) y mezcla con ffmpeg. Aceptación: voz dentro del hueco. Prueba: `scripts/qc_videos.mjs`.
- [ ] 4.5 Render `partida.en.mp4/.webm`, `poster.en.jpg`, `partida.en.vtt`. Aceptación: ≤ 7 MB por archivo, subtítulos sincronizados. Prueba: `qc_videos.mjs`.
- [ ] 4.6 Clip vertical `reto_vertical.en.*` y póster. Aceptación: 20 s ±1 s. Prueba: `qc_videos.mjs`.
- [ ] 4.7 `clip_url(idioma)`, `poster_url(idioma)`, `<track srcLang>` y fallback con aviso en `DemoVideo`/`RetoClip`/`ClipShare`; renombrar los ES a `*.es.*` con alias para no romper enlaces. Prueba: `13_reto_clip.spec.ts` por idioma.
- [ ] 4.8 Plugin de Vite `shells_idioma`: genera `dist/es/index.html` y `dist/en/index.html` (lang, title, description, og, canonical, hreflang, x-default). Aceptación: escenario «hreflang». Prueba: unitaria sobre `dist` + build.
- [ ] 4.9 `vercel.json`: rewrites a `/<lang>/index.html`; SW: `SHELL` con ambas cáscaras y fallback sin conexión por idioma. Aceptación: escenarios de rutas y actualización. Prueba: `verificar_actualizacion_pwa.mjs` (`/`, `/es/`, `/en/`) + `19_actualizacion.spec.ts`.
- [ ] 4.10 Revisar `manifest.webmanifest` (`description`, `lang`) y `apple-mobile-web-app-title`; confirmar instalación única desde ambos prefijos. Prueba: Lighthouse PWA + prueba manual.

**Criterio de salida de la fase 4:** portada en inglés con vídeo, póster y subtítulos propios; `/es/` y `/en/` indexables con `hreflang`; prueba real de actualización verde en los tres prefijos.

## 5. Fase 5 (opcional) — Preferencia en la cuenta (esfuerzo S–M, ≈ 2 días; DEV-BE, DEV-FE, QA-SEG)

- [ ] 5.1 Migración `0011_idioma_perfil.sql`: `profiles.idioma text null check (idioma in ('es','en'))`; RLS existente de dueño. Aceptación: solo el dueño lee/escribe. Prueba: `perfiles_rls.spec.ts`.
- [ ] 5.2 `api/account` (`PATCH`) valida y guarda; `GET` perfil lo devuelve. Aceptación: valores fuera de lista dan 400 `invalid_request`. Prueba: unitaria.
- [ ] 5.3 Cliente: aplicar solo si no hay `battleship.idioma`; al cambiar con sesión, actualizar el perfil (nunca al cerrar sesión). Aceptación: escenarios de la capacidad. Prueba: E2E.
- [ ] 5.4 Auditoría de privacidad y de fuga del idioma en la API. (QA-SEG) Aceptación: informe. Prueba: script `scripts/qa_real` contra QA (sin pasar de 10 partidas).

## Qué se puede paralelizar y qué mueve el calendario del otro lote

| Bloque | Paralelo con | Riesgo de choque |
|---|---|---|
| 0.x, 1.A, 1.B (infraestructura) | Todo el trabajo de historia/artefactos | Ninguno: archivos nuevos (`src/i18n/`) y `index.html`/`share.ts`/`DemoVideo` |
| 1.C (`vercel.json`, `online_routes.ts`, SW) | Historia | `vercel.json` y `online_routes.ts` los toca poca gente; coordinar con quien cambie rutas |
| 2.A y 2.C/errores (motor, datos, online) | Historia (solo `src/components/historia/`) | Moderado: `engine/` y `src/online/` son del lote online |
| **2.B y 2.8 (componentes y historia)** | **No**: choca con cualquier PR que cambie esos componentes | **Alto**: acordar ventana tras fusionar el lote de historia (tareas 4.2 y 5.1 abiertas) y los artefactos; si no, rebasar a diario |
| 3 (voz) | 2.C y 4 | Bajo; depende de 1.B y de `gramatica_voz` |
| 4 (medios) | 3 | Depende de 2 terminada (interfaz traducida para grabar) |
| 5 (cuenta) | 4 | Migración aditiva; coordinar el número `0011` con el lote de artefactos |

Reparto sugerido: DEV-FE (1.A–1.D, 2.A–2.C, 3, 4), DEV-BE (0.3, 1.13, 2.10–2.11, 5), QA-E2E (0.4, 1.19–1.20, 2.16–2.18, 3.10), QA-SEG (2.19, 5.4).

## Notas de la entrega fases 0–1

- Pendientes: 0.2 (confirmación del lote de artefactos), 1.4 (spike de peso: cada diccionario pesa ~2,2 kB gzip con 90 claves), 1.9 (`formato.ts`), selector en ajustes/perfil (1.8, solo portada y menú de modo), 1.15 (offline cubierto por `verificar_actualizacion_pwa.mjs`, no por `19_actualizacion.spec.ts`).
- 0.4 se cubre en `tests/e2e/24_idioma.spec.ts` (el nombre `21_…` ya existe). Orden de campaña congelado en `tests/unit/historia_campana.spec.ts` + `tests/unit/datos/orden_campana_fijo.json`.
- Los rewrites de `vercel.json` no se han probado en un despliegue de vista previa real, solo con un servidor que los imita.
