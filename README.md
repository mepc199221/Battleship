# Batalla Naval · Centro de mando

Juego web de estrategia militar: elige un país enemigo en el mapa mundial y dirige el ataque por **clics** o por **órdenes de voz** en español.

| | |
|---|---|
| **Versión** | 1.4.0 |
| **Autor** | Miguel Pérez ([@mepc199221](https://github.com/mepc199221)) |
| **Repositorio** | https://github.com/mepc199221/Battleship |
| **Stack** | React 18 · TypeScript · Vite · Tailwind · three.js · Supabase · Vercel · Playwright · PWA · Electron · Capacitor (detalle y versiones en [Stack tecnológico](#stack-tecnológico)) |

### Historial de versiones

| Versión | Contenido |
|---|---|
| **1.0.0** | Primera versión: mapa mundial interactivo, despliegue de flota, combate por clic y por voz en español, IA enemiga con tres niveles, bitácora de partidas y memoria de la IA (`memoria.json`), skill `memoria-batalla` y suite de pruebas con Playwright. |
| **1.1.0** | Banda sonora con 3 pistas seleccionables, sonido de disparo (propio y enemigo), alarma de casco alcanzado y efectos visuales (destello, explosión, onda en el agua y sacudida al hundir un barco). |
| **1.2.0** | Flota en 3D (three.js) con modelos por tipo de buque, rotación con tecla R / clic derecho / selector, colocación de buques por voz con confirmación («¿Confirma, General?»), confirmación de los ataques por voz con la posición marcada en el radar y marcador de los últimos disparos. |
| **1.3.0** | Menú de modo (computadora o versus local de 2 a 4 jugadores), fondo de agua en los tableros, barcos hundidos en llamas, potenciador «Ráfaga» (3 disparos seguidos) con recompensas por jugar y entre partidas, y textos de memoria como «memoria para futuros ataques». |
| **1.4.0** | Instalable como aplicación: PWA (Windows, macOS, Linux, Android e iOS desde el navegador), instaladores de escritorio con Electron (.exe, .dmg, AppImage), APK de Android con Capacitor, workflows de GitHub Actions para publicarlos, página de inicio, generales por país y diseño adaptado a móvil. |

## Instalación

Requisitos: **Node.js 24 o superior** (los scripts `scripts/*.mjs` ejecutan TypeScript directamente) y Git.

```bash
git clone https://github.com/mepc199221/Battleship.git
cd Battleship
npm install
npx playwright install chromium   # opcional: solo para las pruebas y para regenerar iconos
npm run dev                       # http://localhost:5173
```

Versión de producción: `npm run build` genera `dist/` (rutas relativas: se puede servir desde cualquier carpeta o desde `file://`).

## Instalar la aplicación en Windows, macOS, Linux, Android e iOS

Hay tres caminos. **Si quieres control por voz, usa el primero.**

### 1. Como PWA desde el navegador (todas las plataformas, con voz)

Abre el juego (`npm run preview` tras compilar, o la URL de GitHub Pages `https://mepc199221.github.io/Battleship/` una vez activado *Settings → Pages → Source: GitHub Actions*) y:

| Plataforma | Cómo |
|---|---|
| Windows / macOS / Linux (Chrome o Edge) | Botón **Instalar aplicación** del juego, o el icono de instalar en la barra de direcciones. |
| Android (Chrome) | Menú ⋮ → **Instalar aplicación** / **Añadir a pantalla de inicio**. |
| iPhone / iPad (Safari) | **Compartir → Añadir a pantalla de inicio**. |

Tras la primera visita funciona sin conexión.

### 2. Instaladores listos (pestaña *Releases* de GitHub)

Se generan solos al subir una etiqueta `v*` (workflow `.github/workflows/release.yml`):

| Sistema | Archivo | Nota |
|---|---|---|
| Windows | `BatallaNaval-…-win-x64.exe` (instalador y versión portable) | SmartScreen avisará de «editor desconocido» porque no está firmado: *Más información → Ejecutar de todas formas*. |
| macOS | `.dmg` / `.zip` | Sin firmar: clic derecho → *Abrir* la primera vez (Gatekeeper). |
| Linux | `.AppImage` | `chmod +x` y ejecutar. |
| Android | `.apk` (debug) | Hay que permitir «instalar apps de orígenes desconocidos». |

### 3. Compilarlos tú mismo

```bash
npm run desktop:build:win     # Windows  -> release/*.exe   (necesita Windows)
npm run desktop:build:mac     # macOS    -> release/*.dmg   (solo se puede en macOS)
npm run desktop:build:linux   # Linux    -> release/*.AppImage
npm run desktop:dev           # abre la app de escritorio sin empaquetar (tras npm run build)
npm run android:build         # APK     -> android/app/build/outputs/apk/debug/
```

El APK necesita **JDK 21** y el **Android SDK** (`ANDROID_HOME`). Los iconos salen de `public/favicon.svg` con `npm run iconos`.

### Limitaciones (honestas)

- **La voz solo funciona en el navegador** (Chrome/Edge/Safari, es decir, la PWA). Dentro de Electron y del WebView de Android la API de reconocimiento de voz no está disponible: allí se juega por clic y por texto.
- La memoria de la IA se guarda en el almacenamiento local de cada instalación; el archivo `memoria.json` y el hook de la bitácora solo existen con `npm run dev`.
- Verificado en esta máquina (Windows): compilación web, instalador `.exe` de Windows. **No probado aquí**: `.dmg` (requiere macOS), AppImage, APK (no hay Android SDK local; se compila en GitHub Actions) ni la instalación PWA en iOS.

## Idiomas (español / inglés)

- Español por defecto; inglés con el selector `ES | EN` de la portada (y del menú de modo), visible sin sesión. La elección se guarda solo en el navegador (`battleship.idioma`); no depende de la sesión ni se envía a la API ni a Sentry.
- Resolución: prefijo de ruta (`/es/`, `/en/`; solo vale para esa visita y no se guarda) > idioma guardado > idioma del navegador > español. En Electron, Capacitor y `base './'` no hay prefijos.
- Textos: `src/i18n/textos/es.ts` y `en.ts` (claves `<area>.<pantalla>.<elemento>`, marcadores `{param}`, plurales `_one/_other`), cargados con `import()` perezoso. **Todo texto nuevo entra con clave.** `npm run i18n:check` revisa la paridad; `?idioma=pseudo` (solo desarrollo) pseudo-localiza.
- Recursos públicos: usar `url_publica('demo/x.mp4')` (BASE_URL), nunca `./`. `vercel.json` tiene rewrites explícitos para `/es`, `/en` y sus salas.
- Actualización PWA por prefijo: `MSYS_NO_PATHCONV=1 node scripts/verificar_actualizacion_pwa.mjs [/ /es/ /en/]`.
- Fase actual: portada, menú de modo, aviso de actualización e instalación. El resto de pantallas sigue en español (fase 2); la voz solo entiende español.

## Comandos

```bash
npm install
npx playwright install chromium   # una sola vez
npm run dev                       # http://localhost:5173 (usa otro puerto si está ocupado)
npm run build
npm run test:e2e                  # E2E + unitarias (levanta Vite en el puerto 5273)
npm run test:e2e:ui
```

## Menú lateral «Opciones de juego»

El botón ☰ (esquina de la portada; icono pequeño en la cabecera durante las partidas) abre un panel lateral accesible (`role="dialog"`, foco atrapado y devuelto, Esc, clic fuera) con la ayuda y las utilidades, en este orden:

- **Ayuda**: «Cómo se juega» (tutorial) y controles y voz.
- **Idioma**: selector ES | EN.
- **Artefactos**: entrada a la tienda e inventario (solo con el modo online; sin sesión pide iniciar sesión) y la lista «Qué hace cada artefacto», con los textos de `src/online/artefactos/textos.ts`. `MenuOpciones` acepta `demo_artefacto(id)` para colgar ahí un demo animado de cada poder.
- **Aplicación**: instalar (si está disponible), aviso y botón de actualizar, y la versión.

En el modo historia el menú pausa la ruta al abrirse y la reanuda al cerrarse (solo si la pausó él); ninguna tecla escrita en el menú llega a los controles del juego. Componente: `src/components/MenuOpciones.tsx`; las pruebas usan `abrir_menu_opciones` de `tests/e2e/helpers.ts`.

## Órdenes de voz (Chrome / Edge)

- Mapa: `Atacar Japón`, `Seleccionar Brasil`, `Desplegar flota`
- Despliegue: `Coloca el portaaviones en B3 vertical`, `Acorazado en C4 horizontal`, `Pon el submarino en F7`, `Coloca en G2` (el siguiente buque de la lista), `Vertical`, `Rotar`, `Despliegue automático`, `Iniciar batalla`
- Combate: `Fuego en B4`, `Lanzar misil a C diez`, `Atacar Alfa 5`, `Disparar en D-7`, `ce diez`, `be cuatro`
- Confirmación: `Sí` / `Confirmo` / `Ejecutar` / `Adelante` / `Fuego` ejecutan la orden pendiente; `No` / `Cancelar` / `Negativo` la anulan.
- Sin soporte de voz o sin permiso de micrófono: el cuadro "Orden escrita" usa el mismo parser.

## Modo determinista (pruebas)

`/?test_mode=true` (o `window.__BATTLESHIP_TEST_MODE__ = true` vía `addInitScript`):

- Flota enemiga fija: A1-E1, A3-D3, A5-C5, A7-C7, A9-B9. El resto es agua.
- Flota del jugador fija y IA con semilla fija; turno enemigo de 60 ms.
- La voz sintética no suena: cada frase se guarda en `window.__battleship_spoken__`.

## Estructura

- `src/engine/` — lógica pura (tablero, flota, IA, turnos, memoria y aprendizaje).
- `src/services/` — parser de voz, países, sonido (Web Audio), radio (SpeechSynthesis).
- `src/hooks/` — `use_voice_control` (Web Speech API) y `use_battle_game`.
- `src/components/` — WorldMap, TacticalBoard, BattleLog, VoiceControls, etc.
- `scripts/` — plugin de Vite para `memoria.json` y CLI `memoria.mjs`.
- `memoria.json` — bitácora y aprendizaje de la IA (versionado).
- `vault/` — bóveda de Obsidian con la documentación y la bitácora de partidas.
- `.claude/skills/memoria-batalla/` — skill de Claude Code.
- `tests/e2e/` — Playwright E2E; `tests/unit/` — parser, motor y memoria.

---

## ¿Qué estamos diseñando?

Un juego web de estrategia militar estilo **Batalla Naval (Hundir la Flota)** donde el jugador es un **General de Guerra**. La partida tiene tres fases:

1. **Mapa mundial (selección de objetivo).** Un mapa interactivo (`react-simple-maps` + TopoJSON de `world-atlas`) permite pasar el cursor sobre un país (tooltip con nombre y nivel de flota) y hacer clic, o decir *«Atacar Japón»*. Un panel de resumen táctico muestra el nivel del enemigo (Recluta, Veterano o Élite) y el botón **Desplegar flota**.
2. **Despliegue.** El jugador coloca sus cinco buques (Portaaviones 5, Acorazado 4, Crucero 3, Submarino 3, Destructor 2) a mano, con rotación y vista previa, o con despliegue automático.
3. **Combate.** Dos tableros de 10×10 (columnas A-J, filas 1-10): el **radar enemigo**, donde se dispara, y la **flota aliada**, donde se ven los barcos propios y los ataques recibidos. Los turnos alternan; la IA enemiga busca (aleatoria, ajedrez o probabilidades, según el nivel) y, tras un impacto, caza celdas adyacentes y prolonga la línea.

### Control por clic o por voz (intercambiable en cualquier momento)

- **Clic:** sobre una celda del radar enemigo.
- **Voz:** botón de micrófono con escucha continua (Web Speech API, `es-ES`, `es-MX`, `es-AR`, `es-419`). El parser tolera variaciones: *«Fuego en B4»*, *«Lanzar misil a C diez»*, *«Atacar Alfa 5»*, *«Disparar en D-7»*, *«be cuatro»*, *«ce diez»* y alfabeto fonético.
- **Respuesta por radio:** el cuartel general contesta con `SpeechSynthesis` (*«Impacto confirmado en B4»*, *«Negativo, agua en C7»*, *«Barco enemigo hundido»*). Mientras habla, el reconocimiento ignora lo que oye para no responderse a sí mismo.
- **Respaldo:** si el navegador no soporta voz o se niega el permiso, aparece un aviso y un cuadro de **órdenes escritas** que usa el mismo parser.
- **Feedback:** registro de radio con hora, estados visuales (sin explorar, agua, impacto, hundido), contador de buques a flote, efectos de sonido sintetizados (radar, misil, impacto, agua) y modal de victoria o derrota.

### Arquitectura

| Capa | Carpeta | Responsabilidad |
|---|---|---|
| Motor | `src/engine/` | Lógica pura y determinista: tablero, flota, disparos, IA, turnos. Sin React ni DOM. `snake_case`. |
| Servicios | `src/services/` | Parser de voz, catálogo de países, sonido (Web Audio), radio (`SpeechSynthesis`), modo de prueba. |
| Hooks | `src/hooks/` | `use_voice_control` (Web Speech API con manejo de errores) y `use_battle_game` (turnos, sonido y voz). |
| UI | `src/components/` | WorldMap, TargetBriefing, FleetPlacement, TacticalBoard, BattleLog, VoiceControls, EndgameModal. |
| Pruebas | `tests/` | E2E con Playwright (mock de la Web Speech API) y pruebas unitarias del parser y del motor. |

Decisiones de diseño: el estado del juego es inmutable y los reducers son puros (incluso el generador aleatorio, que guarda su semilla en el estado); los `data-testid` están en todos los elementos clave; el catálogo de países se generó una vez a partir de `world-atlas` e `i18n-iso-countries`, y la dependencia de generación no queda en el proyecto.

### Calidad automatizada

la suite completa (E2E + unitarias; ver `npm run test:e2e`): selección en el mapa, ataque por clic, órdenes de voz simuladas con `page.addInitScript()`, flujo de victoria, despliegue manual, error de permiso del micrófono y navegador sin voz. Además se comprueba que la IA de nivel 3 necesita menos disparos que la de nivel 1.

---

## Flota en 3D y órdenes de voz con confirmación

**Flota en 3D.** Los buques se dibujan con [three.js](https://threejs.org/) como una capa transparente exactamente encima de las casillas (los clics siguen llegando a ellas). Los modelos son procedurales, sin archivos externos: portaaviones con cubierta de vuelo, isla y aviones; acorazado con torretas; crucero; submarino y destructor. Tienen sombras y balanceo; si un buque es alcanzado arde, y al hundirse se oscurece y escora (en el radar enemigo solo aparecen los hundidos). `three` se carga aparte y bajo demanda, y si el navegador no tiene WebGL se usa el tablero 2D de siempre. Código: `src/services/ship_models.ts` y `src/components/Fleet3D.tsx`.

**Orientación al desplegar.** Selector *↔ Horizontal / ↕ Vertical*, tecla **R**, **clic derecho** sobre el tablero o la orden de voz `Rotar`. Al pasar el ratón se ve el buque fantasma en 3D (verde si cabe, rojo si no).

**Confirmación por voz.** Cuando se da una orden por voz (no al escribirla ni al hacer clic), el HQ repite lo que escuchó y espera la respuesta antes de ejecutarla:

| Orden | Qué se muestra antes de ejecutar |
|---|---|
| `Coloca el portaaviones en B3 vertical` | «Entendí: Portaaviones en B3, vertical. ¿Confirma?» + buque fantasma en 3D en esa posición |
| `Fuego en C4` | «Fuego en C4. ¿Confirma?» + casilla C4 marcada (⌖) en el radar enemigo |

Se responde con la voz (`sí`, `confirmo` / `no`, `cancelar`) o con los botones *Ejecutar* y *Cancelar*. Una orden nueva reemplaza a la pendiente y caduca a los 20 s. Si el buque se sale del tablero o choca con otro, avisa en el acto sin pedir confirmación. El interruptor **Confirmar voz: ON/OFF** la desactiva. El marcador del panel derecho muestra siempre el *último disparo propio* y el *disparo enemigo* (también resaltado en el tablero).

> En `?test_mode=true` la confirmación está desactivada para que las pruebas sean deterministas (`&confirmar=on` la activa).

## Modos de juego

El menú **Modo de juego** (arriba, en la fase del mapa) permite elegir computadora, versus local u online (el modo historia se abre solo desde la portada):

- **Contra la computadora:** el flujo de siempre (país enemigo en el mapa, IA con memoria, ráfagas y control por voz).
- **Versus · 2 a 4 jugadores (local):** todos en el mismo equipo, por turnos. Se elige el número de jugadores y sus nombres; cada uno despliega su flota en secreto (pantalla de relevo «Pase el dispositivo»). En cada turno el jugador elige **un solo tablero rival** y dispara **una vez** en él; después aparece el relevo con el resultado del disparo para el siguiente jugador. Quien se queda sin buques queda **eliminado** (sale del turno y ya no es objetivo) y gana el último con flota. Código: `src/engine/versus.ts` (motor puro) y `src/components/VersusGame.tsx`.

- **Modo historia · «Conquista los mares» (solo desde la portada):** se navega un barco en 3D por la ruta de un país y se derriban rocas, barcos pequeños y misiles apuntando con el cursor o tocando el objeto (cada uno tiene vida y barra); un timeline superior marca oleadas y jefe final. Una ruta por país, con dificultad según su nivel; al completarla se conquista y el progreso se guarda en la cuenta online. El servidor elige la semilla y reejecuta la partida para validar el resultado. Diseño en `docs/historia/DISENO.md` y especificación en `openspec/changes/modo-historia/`.

### Modo historia y ranking

- **Recompensas y pantalla completa:** en los niveles 2 y 3 aparecen cajas en los carriles: **Reparación** (corazón, +1 de casco) y **Radio** (aparato con antena, se guarda en la bodega, máx. 2). El Radio se lanza con el botón, la tecla **R** o la voz («radio») y dispara una ráfaga de 4 misiles (enfriamiento de 1,5 s). El botón **Pantalla completa** del modo historia usa la Fullscreen API (o un respaldo CSS en iPhone); en el teléfono intenta bloquear la orientación horizontal y avisa «Gira el teléfono» si está en vertical.

- **Entrada:** el único acceso es la tarjeta destacada de la portada («Regístrate para guardar tu progreso»); ya no está en el menú de modos.
- **Escudo y poderes elementales (Fase 2):** desde «Mi equipo» (con sesión) se llevan al modo historia el **Escudo** y los poderes **Fuego**, **Hielo**, **Rayo** y **Corrosión** (1 unidad de cada uno por ruta, máximo 2 entre Escudo y poderes y 4 unidades en total; los límites se explican en pantalla). En la ruta aparecen sus botones con tecla **1** a **5** (Escudo, Fuego, Hielo, Rayo, Corrosión) y voz («escudo», «hielo», «rayo», «corrosión», «poder de fuego»; «fuego» solo sigue disparando). Los poderes comparten un enfriamiento de 3 s visible en una barra; Fuego y Hielo muestran su duración restante y el Escudo sus impactos. **Rayo** y **Corrosión** se apuntan: botón o tecla, y luego toque/clic sobre el objetivo, o flechas + Enter (Esc cancela); sin objetivos no se gasta. Los efectos (arcos, escudo, marcas ▲ ◆ ❄) existen en 3D y 2D y respetan `prefers-reduced-motion`. El diálogo final lista el equipo usado y lo devuelto. Números y balance: `docs/artefactos/BALANCE_FASE2.md`.
- **Guardar el progreso exige cuenta:** sin sesión se puede jugar, pero el progreso vive solo en memoria. El selector y el diálogo final lo avisan («Tu resultado NO se guardó») con el botón «Iniciar sesión / Registrarse», que lleva al acceso online y, al terminar o cancelar, vuelve al modo historia. Si el despliegue no tiene el modo online activo solo se muestra el aviso.
- **Dos rankings diferentes** (pantalla «Ranking», dos pestañas): **Entre amigos** (verde; victorias en partidas online contra tus amigos) y **Global** (ámbar; puntos del modo historia de todos los jugadores registrados: Puesto · Jugador · Puntos · Estrellas · Países; tu fila resaltada y tu puesto aunque estés fuera del top 20; requiere sesión). «Ver ranking» del modo online abre «Entre amigos»; «Ver ranking global» del modo historia abre «Global».

> El versus es local (mismo dispositivo). Una partida en red necesitaría un servidor (WebSocket) y no está incluida. En el versus no hay ráfagas ni control por voz.

## Potenciadores: la Ráfaga

La **Ráfaga** permite **3 disparos seguidos** en un turno antes de que responda el enemigo (el enemigo no tiene potenciadores). Se activa con el botón del panel *Arsenal* o diciendo `Ráfaga`. El arsenal guarda hasta 3.

| Cómo se gana | Recompensa |
|---|---|
| Hundir un buque | +1 ráfaga |
| 3 aciertos seguidos (se reinicia al fallar) | +1 ráfaga |
| Ganar una partida | +1 ráfaga para la siguiente (las sobrantes también se conservan) |
| Ganar sin perder ningún buque | +2 ráfagas para la siguiente |

Las cifras están en `src/engine/power_ups.ts` para equilibrarlas. Las ráfagas entre partidas se guardan en el navegador (en `?test_mode=true` no, salvo `&arsenal=on`).

## Aspecto

Los tableros tienen **fondo de mar** azul con oleaje suave (se detiene con «reducir movimiento» del sistema). Un buque **hundido** aparece en el tablero en llamas, oscurecido y escorado, con humo; un buque alcanzado muestra fuego en la casilla dañada.

## Bóveda de Obsidian

La carpeta [`vault/`](vault/) es una **bóveda de [Obsidian](https://obsidian.md/)** con todo lo referente al juego (reglas, diseño, arquitectura, calidad, proyecto y hoja de ruta) y la **bitácora del historial de partidas**. Para abrirla: Obsidian → *Abrir carpeta como bóveda* → `vault/`, y empieza por `00 - Inicio`.

La bitácora (`vault/05 - Bitácora/`) se **genera desde `memoria.json`**, es decir, con las partidas reales: un índice, las estadísticas de la IA con sus mapas de calor y una nota por partida (propiedades, flotas, tableros y cronología de disparos). Se actualiza sola al terminar una partida con `npm run dev`, o a mano con `npm run vault:bitacora`. Esas notas no se editan (se regeneran); el resto de la bóveda sí. Código: `scripts/vault_bitacora.ts` y `scripts/vault.mjs`.

## Banda sonora y efectos de disparo

Durante la batalla suena música de fondo y se puede cambiar entre **3 canciones** desde el panel *Banda sonora* (elegir una, «Siguiente», pausar y volumen). La elección y el volumen se recuerdan al recargar. «Sonido: OFF» silencia música y efectos, y la música se detiene al terminar la batalla.

| Pista | Estilo |
|---|---|
| Trueno de Acero | Hard rock (riff de guitarra distorsionada) |
| Marcha de Guerra | Épico militar (caja de marcha y melodía) |
| Radar Nocturno | Synthwave (bajo en corcheas y arpegio) |

> **Sobre las canciones:** no se incluyen temas de artistas como AC/DC porque están protegidos por derechos de autor. Las tres pistas son **composiciones originales generadas con Web Audio** (sin archivos de audio). Para usar tus propios MP3 con licencia, copia el archivo a `public/music/` y cambia una entrada de `src/data/music_tracks.ts` por `{ kind: 'file', id, title, style, src: '/music/mi_cancion.mp3' }`.

**Efectos:** estampido y silbido del misil al disparar (el enemigo suena más lejano y sordo), chapoteo en agua, explosión en impacto, alarma cuando te alcanzan; en pantalla, destello y explosión en el impacto, onda en el agua y sacudida del tablero al hundir un barco.

**Pruebas:** en `?test_mode=true` la música no arranca sola (`&musica=on` la activa). `tests/unit/music_tracks.spec.ts` valida las pistas y `tests/e2e/06_musica_efectos.spec.ts` cubre el reproductor, el cambio de canción, la persistencia y los efectos.

## Conservar la partida al recargar

Si se recarga la página por error, la partida no se pierde:

- **Guarda anti-recarga** (`src/hooks/use_proteger_partida.ts`): mientras hay una partida en curso (batalla contra la computadora, versus, ruta del modo historia o sala online en batalla) el navegador pregunta antes de recargar o cerrar. Se quita al terminar o al salir a propósito.
- **Persistencia** (`src/services/partida_en_curso.ts`, clave `localStorage` `battleship.partida_en_curso`): contra la computadora se guarda país, pantalla (mapa con país elegido, despliegue o batalla), flota, tableros, turno, disparos, ráfagas, registro y semilla del enemigo; al abrir la app se restaura exactamente ahí, sin portada, y si el enemigo iba a disparar su turno se reanuda. En versus solo se guarda la batalla (vuelve por «Pase el dispositivo»; el despliegue secreto no se guarda). En el modo historia no se puede reanudar una ruta a medias: se vuelve al selector con el mismo país y el aviso «La ruta se reinició al recargar».
- Solo estado de juego (nada de ids, correos ni datos de cuenta). Versión 1, caduca a las 12 h; lo corrupto, caducado o de otra versión se ignora y se borra.
- Se borra al terminar la partida o al salir a propósito (**Inicio**, tutorial, cambio de modo o empezar otra). Las salas online ya sobreviven por su URL `/sala/<código>` y el estado en el servidor.
- Pruebas: `?sin_persistencia=1` desactiva guardar y restaurar. En `?test_mode=true` la persistencia sigue activa (la semilla fija se respeta porque la semilla del enemigo va dentro de lo guardado).
## Clips para compartir (portada)

La portada tiene un **carrusel de clips verticales 9:16** (`src/components/ClipsCarrusel.tsx`, datos en `src/data/clips_compartir.ts`) para retar a los amigos por WhatsApp:

1. **Reta a tus amigos** (`public/demo/reto_vertical.mp4/.webm/.jpg`, ~20 s): partida contra la computadora.
2. **Reto: Modo historia** (`public/demo/historia_vertical.mp4/.webm/.jpg`, ~28 s, segundo episodio): conversación de chat que reta al amigo, intercalada con metraje REAL del modo historia (mapa con candados, rocas, barcos, misiles, cambio de carril, jefe, victoria y campaña).

Cada diapositiva tiene póster, reproducir/pausar (nada se reproduce solo; solo la diapositiva visible carga y suena), título, descripción y **Compartir** con su propio texto de reto: Web Share con el archivo si el navegador lo permite; si no, WhatsApp (`wa.me`) con el texto y la URL; y descarga del MP4 como último recurso. Flechas, puntos, teclado ← →, deslizar (scroll-snap y puntero) y `prefers-reduced-motion`. Cada clip es un dato con `idioma` y `reto` con marcador `{url}` (preparado para añadir versiones en otros idiomas).

Regenerar el clip del modo historia (Windows, ffmpeg y `video/.venv` con edge-tts; detalles y guion en `docs/diseno/GUION_VIDEO.md`):

```bash
node scripts/grabar_historia.mjs            # metraje real (390x844 a factor 2) → video/public/generado/historia/ (PW_PORT=<puerto libre>)
cd video && npm ci && npm run render:historia   # voz + montaje + mezcla → public/demo/historia_vertical.*
node scripts/qc_videos.mjs                  # control de calidad (formato, duración, códecs, sonoridad, pico, negros, pósters)
```

## Memoria de la IA y bitácora de partidas

La IA enemiga **aprende de cada partida**. Al terminar una batalla (victoria o derrota) el juego la anota en la **bitácora** y actualiza `memoria.json`, un archivo en la raíz del repo que se versiona con git.

### Qué se guarda

| En `memoria.json` | Contenido |
|---|---|
| `partidas[]` | País, nivel, resultado, **ambas flotas** (celdas) y **todos los disparos en orden**. Hasta 500 (las más recientes). |
| `aprendizaje.mapa_barcos_jugador` | Matriz 10×10 (filas 1-10, columnas A-J): dónde coloca sus barcos el General. |
| `aprendizaje.mapa_disparos_jugador` | Matriz 10×10: dónde suele disparar. |
| `aprendizaje.*` | Partidas, victorias, derrotas, precisión de cada bando y resultados por país. |

### Cómo aprende la IA (`src/engine/`)

- **Ataque:** en modo búsqueda pondera las celdas según dónde el jugador solía esconder sus barcos. Si juegas siempre desde las esquinas, la IA te buscará primero ahí. El modo caza no cambia.
- **Defensa:** coloca sus barcos prefiriendo celdas donde casi nunca disparas (`create_learned_fleet`).
- **Confianza:** `min(1, partidas / 10)`. Con 0 partidas la IA juega igual que antes; con 10 o más aprovecha todo su historial (`learning_strength`, en `learning.ts`, fija cuánto pesa frente al azar).
- En `?test_mode=true` la memoria está **desactivada** para que las partidas sean deterministas; `&memoria=on` la activa.

### Dónde se escribe

Un navegador no puede escribir en el repo, así que `npm run dev` incluye un plugin (`scripts/memoria_plugin.ts`) con `GET/POST /api/memoria` que lee y escribe `memoria.json` (valida cada registro, límite de tamaño, nunca pisa un archivo corrupto sin copiarlo). En un build estático (`build` + `preview`) no hay API: el juego guarda en el navegador (`localStorage`) y la bitácora lo indica.

### Ver la bitácora

- En el juego: botón **Bitácora** (cabecera) → estadísticas, mapas de calor y últimas partidas.
- En terminal:

```bash
npm run memoria:resumen                    # añade -- --mapas para ver las matrices
npm run memoria:validar                    # formato + coherencia del aprendizaje
npm run memoria:consolidar                 # recalcula el aprendizaje desde las partidas (tras un merge)
npm run memoria:reiniciar -- --confirmar   # destructivo: guarda un respaldo y vacía la memoria
```

### Skill de Claude Code: `memoria-batalla`

`.claude/skills/memoria-batalla/SKILL.md` enseña a Claude a analizar la memoria («¿qué ha aprendido la IA?», «resume cómo juego»), validarla, resolver conflictos de merge en `memoria.json`, reiniciarla con confirmación y ajustar el aprendizaje. Está en el repo, así que cualquiera que use Claude Code en este proyecto lo tiene.

### Pruebas

`tests/unit/memory.spec.ts` (registro, validación, aprendizaje de ataque y defensa, comportamiento idéntico sin memoria) y `tests/e2e/05_memoria.spec.ts` (guardado, carga, respaldo en navegador y modo de prueba; usan `page.route` y nunca tocan el `memoria.json` real).

---

## Modo online

Partidas entre dos personas con cuenta (usuario y clave), amigos, retos, chat, ranking y récord. El juego local contra la computadora sigue funcionando sin cuenta ni conexión.

- **Arquitectura:** cliente React en Vercel + 8 funciones serverless (`api/`, una por ámbito, dentro del límite de 12 del plan Hobby) + Supabase (Postgres, Auth y Realtime). El servidor es la autoridad: el tablero del rival nunca llega al navegador, y cada tabla tiene políticas RLS.
- **Cuentas y amigos:** inicio de sesión con usuario y clave, perfil con apodo y avatar, código de amigo, lista con presencia en línea en tiempo real y bloqueo.
- **Retos:** por amigo en línea, con aviso en vivo, o por enlace. «Retar por WhatsApp» y «Copiar enlace» comparten el mensaje *«¡Te reto a una batalla naval! Veamos quién tiene mejor estrategia»* junto con el enlace.
- **Partida:** despliegue de flota, turnos de 45 s, chat con límite de ritmo, reconexión y revancha. Al terminar se muestra «¡Victoria!» o «Derrota». Un abandono o 120 s sin señal de vida cierran la sala (`pg_cron`).
- **Mi récord:** una estrella por victoria, rangos de Grumete a Almirante, victorias, derrotas, batallas libradas, precisión e historial. Las partidas con menos de 5 disparos no cuentan.
- **Tutorial:** «Cómo se juega» señala los elementos reales de la pantalla y ofrece una partida de práctica; la portada incluye un video corto de una partida.
- **Seguridad:** tokens de sesión ES256 verificados en el servidor, canales de Realtime privados por usuario y por sala, límite de intentos contra fuerza bruta, registro protegido por Turnstile (falla cerrado si falta su configuración).

### Ramas y entornos

| Rama | Uso |
|---|---|
| `main` | Producción |
| `main-online` | QA en un dominio estable de Vercel; toda funcionalidad nueva entra aquí primero por PR |

Variables de entorno: copia `.env.example` a `.env` (nunca se versiona). Las migraciones están en `supabase/migrations/` y se aplican con `npx supabase db push`.

### Pruebas del modo online

- **Locales:** `npx playwright test` (incluye un servidor simulado del modo online, sin red).
- **Reales contra QA:** guiones en `scripts/qa_real/` — usuarios de prueba `qa_*`, partidas de 2 y 4 jugadores con un oráculo que valida cada disparo, dos navegadores visibles (`ui_dos_navegadores.mjs`, `ui_continuar.mjs`), fase de seguridad (tokens falsos, acceso cruzado, Realtime, fuerza bruta) y `analisis_db.mjs`, que compara la base de datos con lo jugado (disparos, tableros, ganador, resultados, chat y cierre por cron). Requieren las credenciales de QA en `.env` y no se ejecutan en CI.

### Recargas de Anclas (Fase 4, apagadas por defecto)
Pestaña «Recargar» de Artefactos: paquetes con precio fijo en el servidor, pago con tarjeta o Google Pay (Stripe) o PayPal en la página de la pasarela, y opcionalmente en bolívares (pago móvil o transferencia con tasa y cotización bloqueada, confirmación por el dueño). Solo se acreditan Anclas por aviso firmado de la pasarela o conciliación; el saldo y los pedidos van cifrados por usuario. Se activa con `RECARGAS=on` y claves en Vercel: pasos en `docs/artefactos/RECARGAS_ACTIVACION.md`, diseño en `docs/artefactos/RECARGAS.md`, borradores legales (requieren abogado) en `docs/legal/`.

## Stack tecnológico

Versiones instaladas (leídas de `package.json`/`node_modules` y de las herramientas del equipo el 2026-12-27). Cada versión se fija con `package-lock.json`.

| Capa | Tecnología | Versión | Para qué se usa |
|---|---|---|---|
| **Entorno** | Node.js · npm | 24.14 · 11.11 | Ejecuta el proyecto, las funciones y los scripts |
| **Lenguaje** | TypeScript | 5.9.3 | Todo el código (cliente, motor, API); nombres en `snake_case` |
| **Cliente** | React · React DOM | 18.3.1 | Interfaz |
| | Vite · `@vitejs/plugin-react` | 5.4.21 · 4.7.0 | Servidor de desarrollo y empaquetado |
| | Tailwind CSS · PostCSS · Autoprefixer | 3.4.19 · 8.5.35 · 10.7.1 | Estilos |
| | three.js (`@types/three`) | 0.170.0 | Flota 3D y escena del modo historia |
| | react-simple-maps · world-atlas | 3.0.0 · 2.0.2 | Mapa mundial interactivo |
| | `@fontsource/share-tech-mono` | 5.3.1 | Tipografía local (sin CDN, por la política CSP) |
| **Voz y sonido** | Web Speech API (reconocimiento y `speechSynthesis`) | del navegador | Órdenes por voz y modo narrativo |
| | Web Audio API | del navegador | Efectos y música sintetizados |
| **Servidor** | Vercel (funciones serverless, plan Hobby) | — | Hospedaje del cliente y 8 funciones en `api/` |
| | Supabase: Postgres · Auth · Realtime · `pg_cron` | — (plan gratuito) | Cuentas, amigos, salas, chat, ranking e historia, con RLS |
| | `@supabase/supabase-js` | 2.121.0 | Cliente de Supabase (navegador y servidor) |
| | Supabase CLI | 3.8.0 | Migraciones (`supabase/migrations/`, `0001`–`0010`) |
| **Monitoreo** | Sentry (`@sentry/react`, `@sentry/node`, `@sentry/vite-plugin`) | 11.29.0 | Errores sin datos personales (integrado; DSN pendiente) |
| **Pruebas** | Playwright (`@playwright/test`) | 1.66.0 | E2E y unitarias (≈ 870 pruebas) |
| | PGlite (`@electric-sql/pglite`) | 0.6.4 | Base de datos en memoria para probar el servidor |
| **Aplicaciones** | Electron · electron-builder | 45.8.0 · 26.18.1 | Instaladores de escritorio (Windows, macOS, Linux) |
| | Capacitor (`core`, `cli`, `android`) | 9.2.0 | Aplicación Android |
| | PWA (service worker + manifiesto) | — | Instalación desde el navegador |
| **Video y audio** | Remotion (`remotion`, `@remotion/cli`) | 4.0.551 | Video de la portada y clip vertical (proyecto aparte en `video/`) |
| | `video/`: React · TypeScript | 19.3.1 · 7.1.2 | Dependencias propias del proyecto de video |
| | FFmpeg | 9.1 | Mezcla de voz y música, medición de sonoridad |
| | edge-tts (Python) | ver `video/.venv` | Voces neuronales para generar la narración |
| **Desarrollo con IA** | Claude Code · modelo `claude-sonnet-5-5` | — | Construcción asistida con agentes `BS-dev` / `BS-QA` (OpenSpec) |
| | OpenSpec | — | Cambios con propuesta, diseño, especificaciones y tareas (`openspec/`) |

Notas: el **proyecto de video** (`video/`) tiene su propio `package.json` y no forma parte de la aplicación; Remotion es gratis para personas y organizaciones de hasta 3 personas. La versión de edge-tts usa un servicio no oficial de Microsoft (válido para una demo personal; para uso comercial, Azure AI Speech). Para volver a listar versiones: `npm ls --depth=0`.

## Costo de crear este juego (se actualiza a medida que avanza)

Medido con los registros reales de Claude Code (campo `usage` de cada respuesta del modelo, sesión principal **y** subagentes), no con una estimación. Lo calcula `scripts/medir_costo.mjs`; ejecútalo para actualizar estas cifras.

**Última medición: 2026-12-27** · modelo `claude-sonnet-5-5` · 1,668 respuestas del modelo.

| Concepto | Llamadas | Entrada sin caché | Salida | Escritura de caché | Lectura de caché | Costo (USD) |
|---|---:|---:|---:|---:|---:|---:|
| **Total acumulado** | 1,668 | 3,606 | 2,378,928 | 6,058,140 | 252,563,164 | **≈ $68** |
| Sesión principal | 778 | 1,782 | 999,875 | 2,655,978 | 171,789,696 | $37.81 |
| Subagentes (`BS-dev`, `BS-QA`, video…) | 890 | 1,824 | 1,379,053 | 3,402,162 | 80,773,468 | $30.24 |

### Cómo se fue generando

| Día | Etapa | Llamadas | Costo (USD) | Acumulado |
|---|---|---:|---:|---:|
| 2026-12-16 | Juego base: mapa mundial, voz, IA con memoria, banda sonora, flota 3D, versus, bóveda Obsidian | 51 | $3.74 | $3.74 |
| 2026-12-17 | Ajustes y diseño previo del modo online | 175 | $8.62 | $12.36 |
| 2026-12-23 | Modo online: OpenSpec, Supabase, Vercel, cuentas, amigos, salas, chat y ranking | 575 | $23.56 | $35.92 |
| 2026-12-26 | Pruebas reales, seguridad, claves y registro, producción, video con audio | 246 | $8.96 | $44.88 |
| 2026-12-27 | Voces del video, clip vertical, modo historia, mejoras del online, QA con agentes y README | 621 | $23.17 | $68.04 |

Las etapas son aproximadas: se agrupan por el día natural (UTC) de los registros y algunos trabajos cruzan de un día a otro.

### Cómo leerlo

- Es el **equivalente a precio de API** (Sonnet 5.5: $2 por millón de tokens de entrada, $10 de salida, $0.10 de lectura de caché, $4 de escritura de caché a 1 hora y $2.50 a 5 minutos). Con una suscripción de Claude Code no se factura por token.
- El 97 % de los tokens son **lecturas de caché**: en cada llamada se reenvía el contexto acumulado y se cobra a un décimo. Desglose aproximado del total: **lectura de caché ≈ $25** (252 millones de tokens), **salida ≈ $24** (código, pruebas y razonamiento: 2.4 millones de tokens) y **escritura de caché ≈ $19** (6 millones de tokens).
- **Los subagentes son el 44 % del costo.** Cada agente parte de cero y relee archivos, así que repartir el trabajo en muchos agentes cuesta más que hacerlo en una sola sesión, a cambio de paralelismo y de que cada uno se enfoque en su área.
- **Lo que más encarece** es probar contra el entorno real (QA con navegadores, seguridad, partidas reales) y las rondas de corrección; el código nuevo en sí pesa menos.
- No incluye: 5 respuestas de `claude-haiku-5-5` sin tarifa conocida (céntimos), el costo de la infraestructura ni mi tiempo.

### Infraestructura

| Servicio | Plan | Costo mensual |
|---|---|---:|
| Vercel | Hobby | $0 |
| Supabase | Gratuito (500 MB, 200 conexiones Realtime, pausa tras 7 días sin actividad) | $0 |
| Sentry | Gratuito (previsto; los DSN aún están pendientes de configurar) | $0 |
| Voces (edge-tts), Remotion, FFmpeg | Gratuitos (uso personal) | $0 |

Si el juego crece conviene revisar los límites del plan gratuito (`docs/online/SETUP.md`) y pasar Supabase a Pro, que además habilita la protección contra contraseñas filtradas.

### Cómo volver a medirlo

```bash
node scripts/medir_costo.mjs            # lee ~/.claude/projects/<este proyecto>
node scripts/medir_costo.mjs <carpeta>  # o una carpeta de registros concreta
```

Se toma el último valor de cada `message.id` (en streaming se registra varias veces) y se suman entrada, salida, escritura y lectura de caché por modelo, por origen (principal o subagentes) y por día. Solo lee los números; no imprime el contenido de las conversaciones.
