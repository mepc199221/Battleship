# Propuesta: Batalla Naval en español e inglés

> Resumen ejecutivo. Especificación completa en `openspec/changes/idiomas-es-en/` (`proposal.md`, `design.md`, `specs/`, `tasks.md`). Verificado sobre `origin/main-online` (7384429), 2026-12-27. Solo documentación: no hay cambios de código.

## Petición

Jugar en **español o inglés**, eligiendo al **inicio**; que **no afecte al inicio de sesión ni a los ajustes** del usuario; valorar rutas `/spa` y `/eng` como páginas aisladas; y **mantener la actualización** de la PWA en ambos idiomas. La moneda del juego necesita nombre traducible: **«Anclas» / «Anchors» ⚓**.

## Recomendación en una frase

**Una sola aplicación y una sola compilación con diccionarios `es`/`en`**, idioma en estado y en `localStorage` (`battleship.idioma`), independiente de la sesión (`ba_online_session`), con **prefijo de ruta `/es/…` `/en/…` solo como enrutado** (enlaces, `<html lang>`, `hreflang`). Sin páginas aisladas ni dos builds.

## Validación de la postura (con evidencia)

| Pregunta | Resultado verificado |
|---|---|
| ¿Una compilación basta para rutas con prefijo? | Sí. En Vercel `base` ya es `/` y el JS/CSS salen absolutos (`/assets/…`); `/sala/:code` e `/invitar/:code` ya se reescriben a `index.html`. |
| ¿Se rompe el service worker o el aviso de versión? | No. `sw.js` (alcance `/`) es «red primero» para navegaciones y guarda un shell único; `version.json` no lleva texto. Sin conexión, `/en/…` recibe el shell. `sw.js` y `version.json` se quedan en la raíz. |
| ¿Hay algo que arreglar antes? | **Sí, un fallo latente:** `index.html` usa `./manifest.webmanifest`, `./favicon.svg`, `./icons/…` y los componentes usan `./demo/…`; Vite **no** los reescribe (medido). Bajo `/en/` o `/sala/X` resolverían a `/en/manifest.webmanifest`, `/en/demo/…`. Se pasan a `%BASE_URL%` / `import.meta.env.BASE_URL` en la Fase 1. |
| ¿Un manifest por idioma? | No: crearía identidades instalables distintas. Uno solo (`id`/`start_url` sin prefijo). |
| ¿Independencia de la sesión? | Ya cierta por construcción: cerrar sesión solo hace `removeItem('ba_online_session')` y no existe `localStorage.clear()` en `src/`. Basta una clave propia y una prueba. |
| ¿Electron/Capacitor? | Sin servidor ni reescrituras: `base './'`, **sin prefijo**, idioma solo por estado. El prefijo se activa solo si `BASE_URL === '/'` (web). |
| **Corrección:** orden de resolución | «Guardado > prefijo > navegador» vale para rutas **sin** prefijo (`/`, `/sala/X`, `/invitar/X`). Con prefijo explícito **gana el prefijo** en esa visita (si no, `/en/` mostraría español y `hreflang` mentiría); el prefijo **no sobrescribe** lo guardado. Solo lo escribe el selector. Lo autodetectado no se guarda. |

### Alternativas descartadas

| Opción | Por qué no |
|---|---|
| **Páginas aisladas** `/spa`, `/eng` (dos builds/subcarpetas) | Dobla build, `VERSION` de caché, `version.json` y avisos (un idioma puede quedar desactualizado); Electron/Capacitor empaquetan un solo `dist`; las salas se comparten entre jugadores de idiomas distintos; cambiar de idioma exige recargar y pierde la partida. |
| **Solo estado, sin ruta** | No hay enlaces por idioma ni metadatos/SEO por idioma; el reto compartido no lleva al destinatario a su idioma. |
| `?lang=en` | No cacheable ni indexable de forma fiable. |

`/spa` y `/eng` se mantienen como **redirecciones** a `/es` y `/en` (dos líneas de `vercel.json`).

## Orden de campaña: debe ser igual en ambos idiomas

`src/engine/historia/campana.ts` ordena por nivel y luego `name_es.localeCompare('es')`. Ordenar por `name_en` cambiaría **131 de 176 posiciones** (medido) y alteraría lo ya desbloqueado por usuarios existentes. Decisión: el orden de datos compartidos (campaña, ranking, amigos) **no depende del idioma**; se congela con una prueba de la lista completa (hash actual `4a5a0f6f9aab`) y, mejor, con una constante fija sin `localeCompare` (independiente de la versión de ICU del servidor). Solo el orden visual del selector usa `Intl.Collator(idioma)`.

## Inventario (cota inferior medida + estimación)

| Área | Medido | Claves estimadas por idioma |
|---|---|---|
| `src/components` (incl. historia, ayuda de voz, tutorial) | 169 literales + 59 líneas JSX; 70 `aria`/`title`/`alt` | ≈ 300 |
| `src/App.tsx` | 36 | ≈ 45 |
| `src/online` (auth, amigos, salas, chat, ranking) | 175 + 84; 21 `aria` | ≈ 300 |
| `src/engine` (frases del motor) | 64 | ≈ 70 → pasan a `{clave, params}` |
| `src/services`, `hooks`, `data` | 25 | ≈ 35 |
| `api/` | 123 | **0**: 41 códigos estables, el cliente ya traduce 38 (`rooms/errors.ts`, `auth/errors.ts`) |
| Léxico de voz | 201 + 114 líneas, 39 alias de países | ≈ 200 entradas por idioma |
| **Total** | **≈ 740** | **≈ 950 ± 100** (≈ 90 `aria`, ~15 plurales, ~40 con parámetros) |

No se traducen: `README.md` (380 líneas), `docs/**` (≈ 525 líneas), `openspec/`, bitácora Markdown del `vault/`.

**Voz — esfuerzo grande (L):** hay que construir la gramática inglesa (verbos, números con homófonos «to/for/ate», columnas con alfabeto fonético, buques, confirmaciones, carriles) y abstraer `voice_command_parser.ts` y `ordenes_voz.ts` por gramática; `VOICE_LANG` pasa de constante `es-419` a `es-419`/`en-US`; narrador con voces `en-*` (37 llamadas a `speak_es`). ≈ 7–9 días-dev incluida prueba con voz humana.

## Tecnología

**Solución propia mínima** (`src/i18n/`: contexto + diccionarios `es.ts`/`en.ts` tipados; `en` debe cumplir `Record<clave de es, string>`, así que **falta o sobra una clave = error de compilación**; `Intl.PluralRules`; claves `snake_case` `<area>.<pantalla>.<elemento>[_one|_other]`). Frente a i18next (~13–16 KB gzip), react-intl (~18–25 KB) o Lingui (compilador): 0 dependencias, ≈ 1,5–2 KB, mejor garantía de paridad. Los pesos de las bibliotecas son órdenes de magnitud de memoria y se re-miden en el spike 1.4. Diccionarios `es` + `en` dentro del bundle (≈ +10 KB gzip sobre 303 KB) con interfaz `cargar_diccionario` lista para carga diferida cuando haya un tercer idioma. Salida a i18next posible (sufijos `_one/_other`, marcadores `{x}`).

## Otras decisiones

- **Errores:** la API devuelve **solo códigos**; el cliente muestra `error.<código>`. `message` se conserva en el servidor para clientes antiguos en caché.
- **Motor:** deja de devolver frases (`{clave, params}`, `ship_id`), de modo que el registro de batalla se traduce al cambiar de idioma a mitad de partida sin perder estado.
- **Mitad de partida:** el cambio de idioma es solo estado de React; no toca la sala, la sesión ni al rival (el chat del rival no se traduce).
- **Datos y privacidad:** el idioma vive solo en el navegador; no viaja a la API ni a Sentry. Opcional (Fase 5): `profiles.idioma`, solo rellena si no hay elección local, nunca la sobrescribe.
- **Moneda y artículos:** claves traducibles con plural (`moneda.nombre_one` Ancla/Anchor, `_other` Anclas/Anchors; ⚓ como icono aparte); la BD y la API guardan ids y cantidades, nunca nombres. Pedido al lote de artefactos desde ya.
- **Compartir:** textos de reto/amistad en el idioma del remitente; enlaces de sala e invitación **sin prefijo** (el destinatario usa su idioma); enlace de reto a la portada con el prefijo del remitente.
- **Medios:** el vídeo de portada se genera con Remotion + `edge-tts` y graba la interfaz real, así que los clips EN (`partida.en.*`, `reto_vertical.en.*`, `partida.en.vtt`, ≈ +18 MB) van **después** de traducir la interfaz. El `<video>` elige fuente, póster y pista por idioma.
- **Cabeceras y CSP:** sin cambios (todo mismo origen). Rewrites **explícitos** por prefijo (no `/:lang/:path*`, que devolvería HTML con 200 ante cualquier recurso roto).
- **SEO sin segunda compilación (Fase 4):** un plugin de Vite genera `dist/es/index.html` y `dist/en/index.html` (lang, title, description, og, canonical, `hreflang`).

## Pruebas y calidad

- Paridad es/en por compilador y prueba unitaria; `scripts/i18n_check.mjs` (literales españoles en JSX, claves sin usar) y pseudo-localización (`?idioma=pseudo`, +30 %) para desbordes a **390 px**.
- Regresión: ~116 aserciones sobre texto español (60 E2E, 51 unitarias, 5 online) de 787 `test(`; `playwright.config.ts` ya usa `locale: 'es-ES'` y la suite fija `battleship.idioma = es`, así que lo existente no cambia; solo las pruebas nuevas usan `en`. Los localizadores por texto (28 archivos) migran a `data-testid` (ya hay ≈ 1.300 usos).
- E2E por idioma de los flujos principales y online con un navegador en cada idioma; QC de textos EN por una persona.
- **Prueba real de actualización** (`scripts/verificar_actualizacion_pwa.mjs`) parametrizada con `/`, `/es/`, `/en/`, con servidor que imita los rewrites de Vercel y falla si un recurso devuelve `text/html`.

## Plan por fases

| Fase | Contenido | Esfuerzo | Criterio de salida |
|---|---|---|---|
| 0 | Regla «texto nuevo con clave», ids de artículo/moneda, congelar orden de campaña, guardia de independencia | S (0,5 d) | Avisado el otro lote; pruebas de guardia |
| 1 | Recursos a prueba de prefijo; núcleo i18n; selector; rutas + `vercel.json`; SW sin cambios; área piloto (portada) | M (≈ 5 d) | Selector sin sesión; `/es/` `/en/` sin recursos rotos; prueba real de actualización verde en los 3 prefijos; suite verde |
| 2 | Extracción masiva (≈ 950 claves), motor sin frases, errores por código, compartir, E2E por idioma | L (≈ 12–15 d-dev) | 0 literales; paridad; solo códigos; QC EN |
| 3 | Voz y narración en inglés | L (≈ 7–9 d-dev) | Juego por voz en EN; informe ≥ 85 % |
| 4 | Clips EN, subtítulos, cáscaras `/es` `/en`, SEO | M–L (≈ 5–8 d) | Vídeo EN; `hreflang`; actualización verde |
| 5 (opcional) | Preferencia de cuenta (`0011_idioma_perfil.sql`) | S–M (≈ 2 d) | RLS y sin sobrescritura |

**Paralelo:** fases 0–1 no chocan con historia/artefactos (archivos nuevos). **Choque:** la fase 2 toca casi todos los componentes (en especial `src/components/historia/`); necesita ventana tras fusionar los PR del modo historia (4.2 y 5.1 abiertas) y artefactos, o PR pequeños con rebase diario. Mitigación inmediata: **desde ya, todo texto nuevo con clave**.

## Preguntas abiertas (máx. 6, con recomendación por defecto)

1. **¿Idioma por defecto si el navegador no es es/en?** Recomendado: español (producto y comunidad actuales); el selector de la portada lo cambia en un toque.
2. **¿Más idiomas (pt, fr) más adelante?** Recomendado: sí, la arquitectura lo permite (diccionario nuevo + `import()`), pero no se entregan ahora; reevaluar la biblioteca solo si aparece un idioma con plurales complejos.
3. **¿Traducir la documentación (`README`, `docs/`)?** Recomendado: no ahora; solo un `README.en.md` corto (instalar, jugar, enlace) cuando haya portada en inglés.
4. **¿Voz inglesa para el clip, y de qué tipo?** Recomendado: voz neural masculina `en-US` análoga a `es-MX-JorgeNeural` (mismo aviso de uso de `edge-tts`); no grabar locución humana salvo que se quiera calidad de marketing.
5. **¿Nombre de la app en inglés?** Recomendado: mantener «Batalla Naval» como marca en ambos idiomas y usar «Naval Battle»/«Battleship» solo en título y descripción de `/en/` (el manifest no se localiza).
6. **¿Debe el prefijo `/en/` mandar sobre el idioma guardado?** Recomendado: sí, solo en esa visita y sin guardarlo (corrección a la postura inicial); los enlaces de sala/invitación no llevan prefijo para respetar el idioma del destinatario.
