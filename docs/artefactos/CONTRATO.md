# Contrato de la API de artefactos (Fase 1) · ESTABLE

Fuente de tipos: `src/online/artefactos/types.ts`. Simulado para el cliente: `src/online/artefactos/mock_artefactos_api.ts` (es un `http_transport`: `crear_mock_artefactos_api()`).
Servidor: una sola función `api/artefactos/[accion].ts`. Todas las rutas exigen JWT (`401 unauthenticated` sin sesión) y responden con `Cache-Control: no-store`. Errores: `{ error: { code, message } }`.

## Reglas para el cliente
- **Solo ids y cantidades.** La API no devuelve nombres ni descripciones: el cliente traduce con las claves `artefactos.item.<id>.nombre`, `artefactos.item.<id>.descripcion`, `artefactos.motivo.<reason>` y la moneda «Anclas» con `moneda.nombre`, `moneda.simbolo` (⚓), `moneda.unidad_uno/otros`. Nada de cadenas de interfaz escritas a mano.
- El servidor es la autoridad: precio, saldo y posesión se ignoran si el cliente los envía (clave desconocida = `400 invalid_request`).
- El saldo en la base está cifrado por usuario; la API lo devuelve como entero ya descifrado solo al dueño.

## Rutas (`/api/artefactos/<acción>`)
| Acción | Método | Entrada | Respuesta |
|---|---|---|---|
| `catalogo` | GET | `?kind=&mode=&rarity=` (opcionales) | `{ items: item_tienda[] }` |
| `inventario` | GET | | `{ items: {item_id, qty}[], equipment: {casco, estela, hundimiento} }` |
| `saldo` | GET | | `{ balance, earned_today, daily_cap, streak, can_claim }` |
| `comprar` | POST | `{ item_id, qty, idem_key }` | `{ ok, item_id, qty, total, balance, owned, replay }` |
| `equipar` | POST | `{ slot, item_id \| null }` | `{ equipment }` |
| `bonificacion` | POST | | `{ amount, streak, balance }` o `409 already_claimed` |
| `historial` | GET | `?cursor=` | `{ movements: {delta, origen, reason, created_at, balance_after}[], next_cursor }` (20 por página, más recientes primero) |

- `idem_key`: UUID del cliente, uno por intento de compra. Si la respuesta se pierde, reintentar con la MISMA clave devuelve `replay: true` sin cobrar otra vez.
- `comprar` es atómico: cobro, inventario y asiento del libro en una sola transacción; el doble gasto concurrente se resuelve en el servidor (el cliente solo ve `insufficient_funds` si no alcanza).
- Equipar un cosmético multirranura (p. ej. `estilo_fantasma`) ocupa todas sus ranuras; `item_id: null` desequipa solo esa ranura.
- `catalogo.available`: se puede comprar ahora (no mira el saldo).

## Errores nuevos
| code | HTTP | Cuándo |
|---|---|---|
| `insufficient_funds` | 402 | Saldo menor que el total |
| `item_not_found` | 404 | Id inexistente |
| `item_unavailable` | 409 | Artículo retirado |
| `max_stock_reached` | 409 | Superaría `max_stock` |
| `already_owned` | 409 | Permanente ya poseído |
| `already_claimed` | 409 | Bonificación de hoy ya reclamada |
| `slot_mismatch` | 400 | El artículo no es de esa ranura |
| `not_owned` | 403 | No lo posees (equipar o llevar a historia) |
| `loadout_invalid` | 422 | Equipo de historia fuera de límites |
| `rate_limited` | 429 | `comprar`: 20/min por usuario (con `retry_after_s`) |
| `config_error` | 500 | El servidor no tiene configurado el cifrado (no escribe nada) |

Existentes que también aplican: `unauthenticated`, `invalid_request`, `method_not_allowed`.

## Catálogo de la Fase 1 (ids)
Cosméticos: `pint_carbon` 150, `pint_coral` 150, `camu_niebla` 600, `camu_arrecife` 600, `estela_dorada` 500, `estela_aurora` 1500, `hund_geiser` 600, `hund_fuegos` 1500, `estilo_fantasma` 4000 (casco+estela+hundimiento). Consumibles (historia): `reparacion` 120, `radio` 200. Referencia: `src/engine/artefactos/catalogo.ts` (los precios reales son los de la tabla `item_catalog`; una prueba comprueba que coinciden).

## Historia: equipo, usos y premio (misma función `api/historia/[accion].ts`)
- `POST /api/historia/inicio { country, equipo?: [{ item_id: 'reparacion'|'radio', qty: 1..2 }] }`: ≤ 4 unidades en total, ids sin repetir. Se descuentan del inventario al iniciar. `403 not_owned` si no hay existencias, `422 loadout_invalid` si el equipo no cumple los límites. Sin `equipo`, igual que antes.
- `POST /api/historia/fin { run_id, eventos, carril, usos?: [{ t, item?: 'radio'|'reparacion' }] }`: sin `item` = `radio`. El servidor reejecuta el motor: un uso sin existencias, en enfriamiento (radio 1,5 s; reparación 3 s) o fuera de tiempo invalida la partida (`422 invalid_run`, no se devuelve nada).
  - Radio equipado: entra en la bodega al inicio (tope 2 junto a los recogidos). Reparación: +2 de casco (tope 5), enfriamiento 3 s; solo se puede usar la que se lleva equipada.
  - Respuesta añadida (solo si el servidor tiene monedero): `anclas: { ganados, tope_diario, balance, devueltos }`. `devueltos` = unidades declaradas y no usadas (id → cantidad), ya reintegradas al inventario.
- Premio en Anclas: conquista (primera vez) 100 + 50 × nivel; 30 por estrella nueva; repetición 20 + 10 × nivel + 10 × estrellas (solo sin conquista ni estrellas nuevas, ≤ 150/día); tope global 400/día; derrotas e inválidas 0.
- Abandonar o iniciar otra ruta con una abierta devuelve el equipo declarado (una sola vez).

## Bonificación diaria
Día UTC del servidor. Racha 1..7: 25, 25, 30, 30, 40, 40, 75 y el ciclo se repite; si se salta un día, la racha vuelve a 1. No cuenta para el tope de 400/día.

---

# Fase 2 · Escudo y poderes elementales en historia (para la UI)

Estado: **motor y servidor listos** en la rama `feature/artefactos-fase2-poderes`; migración `0013_artefactos_poderes.sql` creada y **sin aplicar** a Supabase. Números y balance: `docs/artefactos/BALANCE_FASE2.md`. Todo lo de la Fase 1 sigue igual: sin equipo nuevo, el comportamiento es idéntico.

## Catálogo nuevo (ids del servidor → nombre corto del motor)
| id de catálogo (`item_id`) | Motor (`item` en `usos`) | kind | Rareza | ⚓ | max_stock | Modos | Cursor |
|---|---|---|---|---|---|---|---|
| `poder_fuego` | `fuego` | poder | rara | 400 | 10 | historia | no |
| `poder_hielo` | `hielo` | poder | rara | 400 | 10 | historia | no |
| `poder_rayo` | `rayo` | poder | épica | 900 | 5 | historia | **sí** |
| `poder_corrosion` | `corrosion` | poder | rara | 400 | 10 | historia | **sí** |
| `escudo` | `escudo` | consumible | rara | 250 | 5 | historia | no |

`GET /api/artefactos/catalogo` los devuelve (solo ids y cantidades; los textos son claves del cliente: ya hay nombre y descripción provisionales en `src/online/artefactos/textos.ts`). El simulado `mock_artefactos_api.ts` **no** los lista todavía (usa `catalogo_fase1`; la UI debe pasar a `catalogo` de `src/engine/artefactos/catalogo.ts`).

## Equipo en `inicio` (cambios)
`POST /api/historia/inicio { country, equipo?: [{ item_id, qty }] }` acepta además los 5 ids nuevos. Límites (`src/engine/artefactos/equipo.ts`, mismos en servidor y base): ≤ 4 unidades en total; ≤ 2 de `reparacion`/`radio`; **1** de `escudo` y de cada poder; **como máximo 2 de entre `escudo` y poderes** (`max_poderes_ruta`); ids sin repetir; sin claves extra. Errores: `422 loadout_invalid` (límites), `403 not_owned` (no posee), igual que en la Fase 1.
El selector de la Fase 1 usa `equipables_historia` (solo Reparación y Radio, sin cambios); la UI nueva debe usar `equipables_historia_todos`, `max_por_item(id)` y `max_poderes_ruta`. Para el motor local: `id_motor('poder_fuego') === 'fuego'` y `new Simulacion(semilla, nivel, { fuego: 1, escudo: 1 })`.

## Usos en `fin`
`POST /api/historia/fin { run_id, eventos, carril, usos?: [{ t, item?, x?, y? }] }`:
- `item` ∈ `radio` (o ausente) | `reparacion` | `escudo` | `fuego` | `hielo` | `rayo` | `corrosion`. Un nombre desconocido o `x`/`y` no numéricos → `400 invalid_request` (no toca la partida).
- `x`,`y` (cursor normalizado, `-1..1`, la misma proyección que los disparos) **solo** en `rayo` y `corrosion`; en los demás se ignoran. Fuera de rango, o faltantes, o sin ningún objetivo en pantalla → el uso es imposible.
- Recomendado: enviar **lo que registra `sim.registro_usos`** tal cual (el motor ya lo deja con la forma exacta). Dos usos de artículos DISTINTOS pueden compartir el mismo `t` (p. ej. Escudo y Hielo en el mismo paso); el mismo artículo no, y nunca en orden decreciente; ≤ 6 usos.
- El servidor reejecuta con el motor: un uso sin existencias, repetido (1 por ruta), dentro de los 3 s de enfriamiento común de poderes, sin objetivo o inventado → `422 invalid_run`, la partida queda `invalida` y **no se devuelve el equipo**. Lo declarado y no usado se devuelve (completada, derrota, abandono, nuevo `inicio`); `anclas.devueltos` lo informa (id de catálogo → cantidad).

## Reglas de juego que la UI debe mostrar (motor: `src/engine/historia/simulacion.ts`)
- **Escudo:** `usar_escudo()`; al llegar un obstáculo al barco con el escudo activo se emite `escudo_absorbe` (en lugar de `choque`) y el casco no baja; tras 2 absorbidos se acaba. Estado: `sim.escudo_restante` (impactos que le quedan), `sim.impactos_absorbidos`.
- **Fuego:** `usar_fuego()`; activo 12 s (`sim.fuego_activo`, `sim.fuego_hasta_ms`). Cada disparo que acierta enciende al objetivo (`objeto.quema_prox_ms/quema_fin_ms` definidos); evento `quemadura` por cada daño de 1.
- **Hielo:** `usar_hielo()`; 6 s (`sim.hielo_activo`, `sim.hielo_hasta_ms`) con todo al 50 % (también el jefe); las cajas no se frenan; los misiles del jefe que ya volaban llevan `inmune_hielo`.
- **Rayo:** `usar_rayo(x, y)`; evento `rayo` con `impactos: [{id, x, y, dano}]` en orden (principal, cadena 1, cadena 2) para dibujar el arco. No se consume si no hay objetos.
- **Corrosión:** `usar_corrosion(x, y)`; evento `corrosion_activada` y, cada 2 s, `corrosion_dano`; el objetivo lleva `corr_restantes`.
- **Común:** `sim.puede_usar(item)` (existencias, enfriamiento y, en rayo/corrosión, que haya objetos), `sim.reservas` (`escudo`, `fuego`, `hielo`, `rayo`, `corrosion` que quedan), `sim.enfria_poder_ms` (enfriamiento común, 3 s), `sim.usar(item, x?, y?)` (despacha a todos, devuelve `false` sin efecto si no se puede). **Los eventos de un `usar_*` se leen justo después de llamarlo** (`sim.eventos.slice(antes)`, como con el Radio): `paso()` limpia la lista.
- Eventos nuevos de `evento_sim`: `escudo_activado`, `escudo_absorbe`, `fuego_activado`, `hielo_activado`, `rayo`, `corrosion_activada`, `quemadura`, `corrosion_dano`.
- Los daños de efecto dan puntos al derribar pero no cuentan como disparo ni acierto. Estrellas y puntuación: mismas reglas, sin penalización.

## Qué debe construir la UI (pendiente, otro agente)
1. Textos definitivos y claves i18n es/en de los 5 artículos (hay provisionales en `textos.ts`); tienda y mock con `catalogo`.
2. Selector de equipo con los 5 ids nuevos: 1 unidad, tope de 4 y de 2 «especiales» (mensajes de límite), usando las constantes de `equipo.ts`.
3. HUD de historia: botones o teclas por artículo (estado, existencias, enfriamiento común de 3 s, activo restante de Fuego/Hielo, impactos del Escudo), con teclado, táctil y voz si aplica.
4. Apuntado de Rayo y Corrosión (cursor/toque → coordenadas normalizadas; previsualizar la cadena es opcional).
5. Efectos en `escena3d.ts`/`escena2d.ts` a partir de los eventos nuevos y de los campos `quema_*`, `corr_restantes`, `hielo_activo` (legibles, `prefers-reduced-motion`, ≥ 30 FPS); aviso (`aviso_de`) para cada evento.
6. Enviar `registro_usos` completo en `fin` (ya incluye `item`, `x`, `y`); mostrar `anclas.devueltos` con los ids nuevos; cierre de partida con resumen de usos.
7. E2E (tarea 2.7): usar cada poder con teclado y táctil, sin errores de consola.

# Fase 3 · Salas «artefactos», Desvío y práctica contra la computadora · ESTABLE (backend listo; UI pendiente)

Tipos del cliente: `src/online/rooms/types.ts` (`room_rules`, `room_loadout`, `room_info`, `room_shot.deflected`, `shoot_response.deflected`), `room_client.ts` (`create_room(rules?)`, `get_room_info`, `submit_fleet(code, ships, item?)`, `challenge(friend_id, rules?)`), evento `loadout_declared` en `room_events.ts`. Simulado: `mock_rooms_api.ts` (reglas, Desvío con la misma semántica, `desvio_stock`). Migración: `supabase/migrations/0014_salas_artefactos.sql` (**no aplicada** a ningún Supabase). Sin funciones serverless nuevas: todo cuelga de `api/rooms/[accion].ts` y `api/artefactos/[accion].ts`.

## Reglas de producto (decididas)
- `rules` ∈ `clasica` (por defecto) | `artefactos`, fijada al crear la sala o el reto e inmutable. La revancha hereda la regla.
- Solo las salas `clasica` cuentan para el ranking de amigos y «Mi récord». Las `artefactos` van a un historial aparte (`GET /api/artefactos/partidas`).
- 1 artículo por jugador y partida, declarado en `ready`, visible para ambos antes del primer disparo. Se descuenta del inventario en el mismo guardado atómico del `ready`; se devuelve (una sola vez) si la sala se cierra sin empezar (abandono antes de la batalla o sala inactiva). Una batalla ya empezada no devuelve nada. La revancha no arrastra el artículo.
- Desvío: 2 cargas. Cuando el rival dispara a una casilla ocupada por un buque no impactado del que lo lleva y quedan cargas, el servidor elige al azar (su propio RNG, no reproducible) una casilla **sin buque, no disparada por el tirador y distinta de la apuntada**; resultado `water`, `deflected: true`, una carga menos; la apuntada NO se marca como disparada (se puede volver a apuntar). Un disparo a agua o repetido no gasta carga. El único dato extra para el tirador es que la apuntada estaba ocupada (bit aceptado y por eso el artículo es visible para ambos). Nunca se envía la flota; la casilla apuntada solo queda en la tabla de auditoría del servidor.
- Recompensas online en Anclas (tarea 3.7): **no incluidas** en este corte.

## Cambios en rutas de `/api/rooms/*` (aditivos; las clásicas responden igual que antes)
| Ruta | Cambio |
|---|---|
| `POST /api/rooms` | Cuerpo opcional `{ rules? }`. Valor distinto de `clasica`/`artefactos` → `400 invalid_request` |
| `POST /api/rooms/challenge` | `{ friend_id, rules? }`; el aviso `challenge_received` añade `rules` solo si es `artefactos` |
| `GET /api/rooms/info?code=` | **Nueva.** `{ code, rules, status, joinable }` para que el invitado vea la regla antes de unirse. Sala de un reto ajeno → `404 room_not_found` |
| `POST /api/rooms/join` | Respuesta añade `rules` |
| `POST /api/rooms/ready` | `{ code, ships, item? }`. `item`: `'desvio'` |
| `POST /api/rooms/shoot` | Si hubo desvío la respuesta añade `cell` (donde cayó), `deflected: true`, `deflect_charges_left` y `result: 'water'`, `ship_id: null` |
| `GET /api/rooms/state` | Añade `rules` y `loadouts: { you, opponent }` (cada uno `{ item_id, charges_left }` o `null`); `shots_fired`/`shots_received` pueden traer `deflected: true` |
| `GET /api/artefactos/partidas?cursor=` | **Nueva.** `{ matches: { room_id, won, finished_at, shots, hits, opponent_shots, opponent_hits, opponent_nickname }[], next_cursor }` (20 por página; `finished_at` en ms; el cursor es opaco) |

Eventos de `room:<code>`: nuevo `loadout_declared { player_id, item_id, charges_left }` (justo tras `player_ready`); `shot_resolved` puede traer `deflected: true` y `deflect_charges_left` (con `cell` = casilla de caída, `result: 'water'`, `ship_id: null`).

## Errores nuevos
| code | HTTP | Cuándo |
|---|---|---|
| `items_not_allowed` | 409 | `ready` con `item` en sala `clasica` (no se registra el `ready`) |
| `not_owned` | 403 | `ready` con un artículo que no posee o sin existencias (no se registra el `ready`; el inventario no cambia) |
| `invalid_request` | 400 | `item` desconocido/mal formado o `rules` inválida |
| `config_error` | 500 | Sin clave de cifrado en el servidor al declarar un artículo (no escribe nada) |

Otros códigos conocidos (`not_your_turn`, `cell_already_shot`, `already_ready`, `wrong_phase`) no cambian. Catálogo: `desvio` (defensivo, rara, 350 ⚓, `max_stock` 5, modos `cpu` y `online`); aparece en `GET /api/artefactos/catalogo` al aplicar la migración (la UI necesita sus claves `artefactos.item.desvio.nombre|descripcion`).

## Contra la computadora (práctica, solo motor; sin llamadas al servidor)
`create_game({ ..., practice_items: ['desvio'] })` (también `start_game({ practice_items })` del hook): el jugador recibe 2 cargas de Desvío **sin consumir inventario** (el cliente solo ofrece los poseídos), `game.practice = { desvio_charges }`. `apply_enemy_shot` devuelve `deflected` y `aimed`; `shots_history` marca `deflected`. Las partidas de práctica no se guardan ni la memoria de la IA aprende de ellas (`registrar_partida` las ignora; `construir_partida` pone `practica: true`). Sin premios.

## Qué debe construir la UI
1. Selector «Clásica / Artefactos» (por defecto Clásica) al crear sala y al retar; usar `create_room(rules)`/`challenge(id, rules)`.
2. Al abrir un enlace o un reto: `get_room_info(code)` y mostrar la regla antes de unirse (el aviso `challenge_received` ya trae `rules`).
3. «Mi equipo» antes de `ready` solo si `rules = 'artefactos'`: elegir «Sin artículo» o Desvío (según `GET /api/artefactos/inventario`) y enviar `submit_fleet(code, ships, item)`. Manejar `not_owned` e `items_not_allowed`.
4. Panel con el artículo y las cargas de ambos (`room_state.loadouts`, evento `loadout_declared`), visible antes del primer disparo; mostrar «Desvío usado, quedan N» al defensor.
5. `shot_resolved`/`shoot_response` con `deflected`: animación y texto «¡Desvío! Cayó en X» (usar `cell`); la casilla apuntada sigue libre en el radar del tirador.
6. Historial aparte de partidas «artefactos» (`partidas`) fuera de «Mi récord» y del ranking.
7. Práctica contra la computadora: ofrecer Desvío (si lo posee) y pasar `practice_items`; avisar «Práctica: no consume ni da premios»; mostrar el Desvío de la IA (`deflected`, `aimed`).
8. Textos: `artefactos.item.desvio.nombre|descripcion`, errores `items_not_allowed`, `not_owned`, regla de sala.

## Recargas (Fase 4)
Rutas `recarga_*` bajo `/api/artefactos/`, códigos de error nuevos, límites y decisiones de deuda en `docs/artefactos/RECARGAS.md`. Motivos nuevos del libro: `recarga`, `recarga_reembolso`, `recarga_contracargo`. Con `RECARGAS` apagado todas las rutas de cliente responden `503 recargas_no_disponibles`.
