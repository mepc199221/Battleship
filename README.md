# Batalla Naval · Centro de mando

Juego web de estrategia militar: elige un país enemigo en el mapa mundial y dirige el ataque por **clics** o por **órdenes de voz** en español.

| | |
|---|---|
| **Versión** | 1.1.0 |
| **Autor** | Miguel Pérez ([@mepc199221](https://github.com/mepc199221)) |
| **Repositorio** | https://github.com/mepc199221/Battleship |
| **Stack** | React 18 · TypeScript · Vite · Tailwind · Playwright |

### Historial de versiones

| Versión | Contenido |
|---|---|
| **1.0.0** | Primera versión: mapa mundial interactivo, despliegue de flota, combate por clic y por voz en español, IA enemiga con tres niveles, bitácora de partidas y memoria de la IA (`memoria.json`), skill `memoria-batalla` y suite de pruebas con Playwright. |
| **1.1.0** | Banda sonora con 3 pistas seleccionables, sonido de disparo (propio y enemigo), alarma de casco alcanzado y efectos visuales (destello, explosión, onda en el agua y sacudida al hundir un barco). |

## Comandos

```bash
npm install
npx playwright install chromium   # una sola vez
npm run dev                       # http://localhost:5173 (usa otro puerto si está ocupado)
npm run build
npm run test:e2e                  # E2E + unitarias (levanta Vite en el puerto 5273)
npm run test:e2e:ui
```

## Órdenes de voz (Chrome / Edge)

- Mapa: `Atacar Japón`, `Seleccionar Brasil`, `Desplegar flota`
- Despliegue: `Iniciar batalla`
- Combate: `Fuego en B4`, `Lanzar misil a C diez`, `Atacar Alfa 5`, `Disparar en D-7`, `ce diez`, `be cuatro`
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

## Costo en tokens de crear este juego

Medido con el registro real de la sesión de Claude Code (campo `usage` de cada llamada al modelo), no con una estimación.

**Modelo:** `claude-sonnet-5-5` · **Llamadas al modelo:** 30 · **Medido hasta justo antes de escribir esta sección.**

| Tipo de token | Cantidad | Tarifa (USD por millón) | Costo |
|---|---:|---:|---:|
| Entrada sin caché | 62 | $2.00 | $0.0001 |
| Salida (código, razonamiento, respuestas) | 91,407 | $10.00 | $0.91 |
| Escritura de caché | 227,666 | $4.00 (TTL 1 h) · $2.50 (TTL 5 min) | $0.91 · $0.57 |
| Lectura de caché | 3,707,753 | $0.10 | $0.37 |
| **Total** | **4,026,888** | | **≈ $2.20** (TTL 1 h) · **≈ $1.85** (TTL 5 min) |

**Cómo leerlo**

- El **costo real de construir el juego completo fue de unos 2 dólares** a precio de API. El rango depende de la vigencia del caché: la sesión usa TTL de 1 hora ($2.20); con 5 minutos serían $1.85.
- Casi el 99 % de los tokens son **lecturas de caché**: en cada llamada se reenvía todo el contexto (archivos creados, salidas de pruebas) y se cobra a un décimo del precio. Por eso el total de 4 millones de tokens cuesta poco.
- Lo más caro es la **salida** (el 42 % del costo): cada archivo escrito, unas 3,000 líneas entre código y pruebas, se paga como salida.
- Las tarifas de Sonnet 5.5 ($2 entrada, $10 salida, $0.10 lectura de caché) son las de la API pública. Los dos precios de escritura de caché son los múltiplos habituales (1.25× para 5 minutos y 2× para 1 hora) aplicados a la entrada; no están publicados en una tabla específica del modelo.
- Si usas Claude Code con una suscripción, no se factura por token: esta cifra es el equivalente a precio de API.

**Qué no incluye**

- Los tokens de esta última tarea (medir y documentar el costo), que añaden unos centavos.
- Una sesión pequeña anterior de otro propósito, que no es parte de la construcción del juego.
- Que se repitan estos números exactos si se rehace el proyecto: depende de cuántas correcciones haya, y aquí hubo tres (el puerto ocupado, el patrón de "confirmar" del parser y el clic en Rusia en las pruebas).

**Cómo volver a medirlo**

Los registros están en `~/.claude/projects/<proyecto>/*.jsonl`. Cada respuesta del modelo trae `message.usage` con `input_tokens`, `output_tokens`, `cache_creation_input_tokens` y `cache_read_input_tokens`. Se toma el último valor de cada `message.id` (en streaming se registra varias veces) y se aplica la tarifa.
