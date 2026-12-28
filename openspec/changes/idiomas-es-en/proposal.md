## Why

Hoy toda la interfaz, la voz, la narración y los mensajes de error están en español. Se quiere ofrecer el juego en **español e inglés**, con la elección **al inicio** (portada), sin tocar el inicio de sesión ni los ajustes del usuario, con enlaces compartibles por idioma y **sin perder el mecanismo de actualización** de la PWA (aviso de versión nueva + renovación de caché) en ninguno de los dos idiomas. La moneda del juego también necesita un nombre traducible (recomendado: «Anclas» / «Anchors» ⚓).

La propuesta se ha validado contra el código (ver `design.md`, «Evidencias»): **una sola aplicación y una sola compilación** con diccionarios `es`/`en`, idioma en estado + `localStorage` (`battleship.idioma`), y prefijo de ruta `/es/…` `/en/…` solo como enrutado (reescritura a `index.html`). Se descartan las páginas aisladas por idioma y la solución solo-estado (comparación en `design.md`).

## What Changes

- Módulo `src/i18n/` propio y mínimo: contexto React, diccionarios `es.ts`/`en.ts` tipados (la compilación falla si falta o sobra una clave), `t('clave', {params})`, plurales con `Intl.PluralRules`, formatos con `Intl`.
- Resolución del idioma: prefijo de ruta válido > `battleship.idioma` guardado > `navigator.language` > `es`. Selector visible en la portada y en ajustes, sin pedir sesión. Independiente de `ba_online_session` y de cualquier ajuste.
- Rutas con prefijo: `/es/`, `/en/`, `/es|en/sala/<código>`, `/es|en/invitar/<código>`; `/` y los enlaces `/sala/<código>`, `/invitar/<código>` sin prefijo siguen funcionando. `<html lang>`, `<title>`, `hreflang` y metadatos por idioma.
- Rutas de recursos a prueba de prefijo: `index.html` (`manifest`, `favicon`, `apple-touch-icon`) y `./demo/…` de los componentes pasan a `import.meta.env.BASE_URL` (hoy fallan bajo cualquier ruta con subcarpeta).
- Service worker: el shell sin conexión sirve igual `/en/…`; `version.json`, aviso de versión nueva y renovación de caché sin cambios de contrato.
- Errores del servidor: la API devuelve **códigos estables**; el cliente los traduce (`message` se conserva por compatibilidad con clientes en caché).
- Motor: los mensajes de partida (`describe_player_shot`, etc.) y los nombres de buques dejan de ser texto español dentro de `src/engine/`: pasan a ids y claves.
- Voz: gramática del analizador por idioma (es-419/es-ES, en-US/en-GB), alfabeto fonético en inglés, voces del narrador `en-*`.
- Medios: clips EN (`partida.en.*`, `reto_vertical.en.*`, `partida.en.vtt`) y selección por idioma; texto de reto/amistad por idioma.
- Regla de equipo desde ya: **todo texto nuevo** (modo historia, artefactos, moneda) se escribe con claves, aunque la infraestructura aún no exista.

## Capabilities

### New Capabilities
- `idioma-seleccion`: resolución, selector, persistencia local e independencia de sesión y ajustes; preferencia opcional en la cuenta (fase posterior).
- `idioma-rutas-pwa`: prefijos de ruta, `vercel.json`, `<html lang>`/SEO, manifest único, service worker y actualización por idioma, Electron/Capacitor.
- `idioma-textos`: diccionarios, paridad de claves, errores por código, formatos, plurales, orden de datos independiente del idioma, moneda y artículos traducibles.
- `idioma-voz-narracion`: reconocimiento y gramática de órdenes, síntesis y voces del narrador por idioma.
- `idioma-medios-compartir`: clips, subtítulos, poster y textos de compartir por idioma.

### Modified Capabilities
<!-- Ninguna spec principal cambia de requisitos; los cambios de texto del modo historia y de online se hacen por claves (ver tasks.md, fase 2). -->

## Fuera de alcance

- Más idiomas (pt, fr…): la arquitectura lo permite (diccionario nuevo + carga diferida) pero no se entregan.
- Traducir la documentación (`README.md`, `docs/`, `openspec/`), la bitácora Markdown del `vault/` y los comentarios de código: siguen en español (pregunta abierta 3).
- Traducción automática o en vivo del chat entre jugadores: los mensajes del rival se muestran tal cual.
- Variantes regionales seleccionables por el usuario (es-ES vs es-419, en-GB vs en-US) más allá del idioma de voz por defecto.
- Un servicio externo de traducción (Crowdin, Lokalise…) y cualquier envío de textos a terceros.
- Dos manifests, dos compilaciones o dos dominios.

## Impacto

- **Seguridad y privacidad:** el idioma se guarda solo en el navegador; **no se envía al servidor** ni a Sentry salvo la preferencia opcional de cuenta (fase 5, con migración propia, RLS de dueño). Sin PII nueva. La CSP no cambia (todo es del mismo origen); no se cargan diccionarios de terceros. La API deja de depender de textos: solo códigos, así que no hay inyección de texto por idioma. El prefijo de ruta se valida contra una lista cerrada (`es|en`) antes de usarlo.
- **Compatibilidad:** los clientes viejos en caché siguen leyendo `error.message`; no se elimina. Enlaces existentes (`/sala/…`, `/invitar/…`, `/`) sin cambios. Progreso de historia y ranking no cambian (el orden de campaña es independiente del idioma).
- **Código compartido:** `src/engine/historia/campana.ts` se importa desde `api/`; no puede depender del idioma activo ni de diccionarios.
- **Datos:** sin migraciones en las fases 1–4. La fase 5 (opcional) añade `profiles.idioma` (`0011_idioma_perfil.sql`, aditiva).
- **Suite de pruebas:** ~116 aserciones sobre texto en español (60 E2E, 51 unitarias, 5 online) pasan a `data-testid` o a idioma fijo `es` en pruebas; la suite actual debe seguir en verde en cada fase.
- **Peso:** diccionarios estimados en 35–45 KB sin comprimir por idioma (≈ 9–12 KB gzip), frente a un bundle principal de 1.014 KB / 303 KB gzip; clips EN añaden ≈ 18 MB a `public/demo/` (no se descargan salvo que se reproduzcan).
- **Documentos:** `docs/idiomas/PROPUESTA.md` es el resumen ejecutivo; esta especificación lo formaliza.
