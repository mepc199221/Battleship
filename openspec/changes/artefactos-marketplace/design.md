## Contexto

Depende de `modo-historia` (en producción), `online-salas-partida` y `online-ranking-simple`. Contratos en `docs/online/CONTRATOS.md`. Verificado en el repo (2026-12-27):

- `api/` tiene 8 funciones (`account`, `salud`, `auth/[accion]`, `chat/[accion]`, `friends/[accion]`, `historia/[accion]`, `matches/[accion]`, `rooms/[accion]`); el plan Hobby permite 12. Se reutiliza `despachar()` de `api/_lib/despacho.ts` y `crear_handler()` de `api/_lib/handler.ts`.
- Historia: `inicio`/`fin`/`progreso`; el servidor elige semilla, reejecuta `simular_ruta` (`src/engine/historia/simulacion.ts`) y cierra con `historia_registrar_fin()` (`supabase/migrations/0010_historia.sql`, `security definer`, `search_path = ''`, solo `service_role`).
- Salas: `shoot` (`api/_lib/rooms/room_state.ts`) es una transición pura; `servicio.ts` guarda con `rooms_save(payload)` (atómico, `rev` + `unique (room_id, n)`) y emite eventos públicos; la flota rival nunca sale (`room_boards` solo lectura propia). Un solo disparo por turno (la ráfaga existe solo contra computadora: `src/engine/power_ups.ts`, `salvo_size = 3`).
- Ranking: `match_results` + vista `friends_ranking`; no cuentan partidas con menos de `ranking_min_disparos()` (5) disparos.
- Patrón de seguridad repetido en 0004–0010: RLS de solo lectura propia, `revoke` de escritura a `authenticated`, RPC `security definer` con `search_path = ''`, `execute` solo `service_role`, `on delete cascade` desde `auth.users`.
- Pruebas SQL con PGlite en `tests/online/`; QA real en `scripts/qa_real/` con usuarios desechables.
- **Fase 0 (rama `feature/historia-recompensas`, otro agente; a la fecha de este documento sin commits propios):** recogibles en la ruta (vidas y objetos como **Radio**, ráfaga de misiles a los objetivos). **Supuestos que el agente de Fase 0 debe confirmar** y que esta propuesta toma como contrato: (a) los ids de objeto son `reparacion` y `radio`; (b) sus efectos y números viven como constantes en `src/engine/historia/` (p. ej. `objetos_ruta.ts`) y la simulación los aplica por eventos `uso` deterministas; (c) los recogibles los coloca el generador de rutas desde la semilla (el servidor ya los conoce; no se declaran). Los números de Radio/Reparación de este documento (Radio: 6 misiles de 2 de daño; Reparación: +2 casco) son **provisionales**: manda lo que fije la Fase 0 y el catálogo lee esas constantes (`params` de `item_catalog` solo guarda referencias `{"motor":"radio"}`, no copias).

## Decisiones

### 1. Una sola función nueva y un solo módulo compartido
- `api/artefactos/[accion].ts` con `despachar({ catalogo, inventario, saldo, comprar, equipar, bonificacion, historial })` → 9/12 funciones. Alternativa descartada: añadirlo a `api/account.ts` (mezcla borrado de cuenta con tienda) o a `historia` (los artículos no son solo de historia).
- Lógica pura y puertos en `api/_lib/artefactos/` (`servicio.ts`, `almacen_supabase.ts`, `validar.ts`, `deps_reales.ts`), igual que `historia/`.
- `src/engine/artefactos/` (puro, sin DOM ni red; importaciones con `.js`): `catalogo_tipos.ts` (tipos y claves), `desvio.ts` (resolver Desvío con `rng` inyectado), `elementos.ts` (efectos de poderes sobre objetos de historia), `equipo.ts` (límites de equipo por modo). Lo importan cliente, servidor y pruebas.

### 2. Moneda y libro
- **Anclas** (⚓; EN «Anchors»), entero ≥ 0. Decisión del dueño. El nombre y el símbolo son **claves de traducción** (`moneda.nombre`, `moneda.simbolo`, `moneda.unidad_uno/otros`) en el cliente; el código, los esquemas y las rutas usan el término neutro `anclas`/`balance` y ninguna cadena de interfaz va escrita a mano.
- Saldo en `wallets.balance`, **derivado** del libro: toda variación es una fila de `wallet_ledger` y la actualiza la misma función SQL en la misma transacción. `check (balance >= 0)`. `art_conciliar()` compara `balance` con `sum(delta)`.
- **`origen` del movimiento** (`origen text not null check in ('ganada','compra','regalo','reembolso','ajuste','gasto')`): `ganada` = recompensas de juego; `compra` = Anclas adquiridas con dinero real (solo la Fase 4); `regalo` = promoción o compensación del administrador; `reembolso` = devolución de una recarga o de un artículo; `ajuste` = corrección manual o contracargo; `gasto` = compra de artículos. Además queda `reason` (motivo concreto: `historia_conquista`, `online_victoria`, `bonificacion_diaria`, `recarga`, `contracargo`…). Con `origen` se pueden distinguir Anclas ganadas y compradas más adelante **sin rehacer el libro** (ver pregunta abierta).
- Libro **append-only**: trigger `before update or delete` que lanza excepción (también para `service_role`). Borrado de cuenta: `on delete cascade` desde `auth.users` (la tarea 1.2 fija y prueba la solución para permitir solo la cascada).
- **Idempotencia por referencia externa:** cada hecho que paga o cobra lleva una referencia (partida, sala, día, pedido, pago de la pasarela, `idem_key`). La referencia **no se guarda en claro**: se guarda su índice ciego (`ref_idx`, HMAC; §10) y la unicidad es `unique (user_id, reason, ref_idx)`. Así una partida, una sala, un día o un pago solo acreditan una vez, aunque el proceso se reintente, y la base no contiene los identificadores originales. Compras de artículos: `unique (user_id, idem_idx)` en `purchases`.

### 3. Catálogo (fuente de verdad; precios en la tabla, no en el código)
`item_catalog(id text pk, kind, name_es, desc_es, rarity, price, modes text[], permanent, max_stock, per_run_limit, active, available_from, available_until, sort, params jsonb)`. `kind` ∈ `cosmetico | poder | consumible | defensivo`; `rarity` ∈ `comun | rara | epica | legendaria`; `modes` ⊆ `historia | cpu | online`.

| id | Nombre | kind | Rareza | Precio | Perm. | max_stock | Modos | Efecto exacto y límites |
|---|---|---|---|---|---|---|---|---|
| `pint_carbon` | Pintura «Carbón» | cosmetico | comun | 150 | sí | 1 | h, cpu, online | Ranura `casco`. Solo visual |
| `pint_coral` | Pintura «Coral real» | cosmetico | comun | 150 | sí | 1 | h, cpu, online | Ranura `casco` |
| `camu_niebla` | Camuflaje «Niebla del norte» | cosmetico | rara | 600 | sí | 1 | h, cpu, online | Ranura `casco` (sustituye la pintura) |
| `camu_arrecife` | Camuflaje «Arrecife» | cosmetico | rara | 600 | sí | 1 | h, cpu, online | Ranura `casco` |
| `estela_dorada` | Estela «Espuma dorada» | cosmetico | rara | 500 | sí | 1 | h, cpu (flota 3D) | Ranura `estela`; solo tu pantalla |
| `estela_aurora` | Estela «Aurora» | cosmetico | epica | 1500 | sí | 1 | h, cpu (flota 3D) | Ranura `estela` |
| `hund_geiser` | Hundimiento «Géiser» | cosmetico | rara | 600 | sí | 1 | h, cpu, online | Ranura `hundimiento`; lo ve el rival al hundirse un buque tuyo |
| `hund_fuegos` | Hundimiento «Fuegos artificiales» | cosmetico | epica | 1500 | sí | 1 | h, cpu, online | Ranura `hundimiento` |
| `estilo_fantasma` | Estilo «Fantasma de plata» | cosmetico | legendaria | 4000 | sí | 1 | h, cpu, online | Equipa casco + estela + hundimiento a juego (`params.slots`) |
| `poder_fuego` | Munición incendiaria | poder | rara | 400 | no | 10 | historia; cpu (variante) | Historia: 12 s activa; cada impacto aplica quemadura 1 daño/s durante 3 s (no se acumula, refresca); 1 uso por ruta; jefe: sí. Cpu (práctica): tras un impacto a buque, dispara además a 1 casilla ortogonal contigua aleatoria no disparada (resultado normal); 1 uso por partida |
| `poder_hielo` | Ola de hielo | poder | rara | 400 | no | 10 | historia | Todos los objetos visibles a 50 % de velocidad durante 6 s; no afecta misiles ya lanzados por el jefe; 1 uso por ruta |
| `poder_rayo` | Rayo | poder | epica | 900 | no | 5 | historia | 5 de daño al objetivo más cercano al cursor y cadena a los 2 siguientes más cercanos con 2 de daño; jefe: 5 máx.; 1 uso por ruta |
| `poder_corrosion` | Corrosión | poder | rara | 400 | no | 10 | historia | Objetivo elegido pierde 1 vida cada 2 s hasta 4 de daño total (jefe: máx. 2); no se acumula; 1 uso por ruta |
| `reparacion` | Reparación (botiquín) | consumible | comun | 120 | no | 10 | historia | +2 casco, tope 5. Mismo id y efecto que el recogible de la Fase 0 (provisional). Hasta 2 por ruta |
| `radio` | Radio | consumible | comun | 200 | no | 10 | historia | Ráfaga de 6 misiles autoguiados a los 6 objetos más cercanos, 2 de daño c/u (provisional: manda Fase 0). Hasta 2 por ruta, enfriamiento 10 s |
| `escudo` | Escudo | consumible | rara | 250 | no | 5 | historia | Absorbe los próximos 2 impactos al casco; 1 por ruta |
| `desvio` | Desvío de misil | defensivo | rara | 350 | no | 5 | cpu, online (sala `artefactos`) | 2 cargas por partida; semántica en §7 |

Rarezas orientan precio (común 120–200, rara 250–600, épica 900–1 500, legendaria 4 000). `max_stock` evita acaparar. Cosméticos permanentes: `qty = 1` (check). Los cosméticos no tienen `params` de juego: solo ids de recursos visuales (`{ "malla": "...", "color": "#..." }`), validados por una lista cerrada en el cliente (nada de URLs en el catálogo → sin riesgo con la CSP).

Límites de equipo por ruta de historia: ≤ 4 unidades de consumible/poder en total, ≤ 2 de cada id, ≤ 1 poder elemental distinto de cada tipo por ruta. En sala `artefactos`: 1 artículo de partida por jugador (`kind = 'defensivo'`). Constantes en `src/engine/artefactos/equipo.ts` (el servidor y el cliente leen las mismas).

### 4. Economía
Todo el pago pasa por `art_acreditar(p_user, p_delta, p_origen, p_reason, p_ref_idx, p_detalle_cif)` (el servidor calcula `p_ref_idx` y `p_detalle_cif`: la base nunca recibe la referencia en claro ni tiene claves), que aplica topes y unicidad y devuelve lo realmente acreditado.

| `reason` | Importe | Tope / unicidad |
|---|---|---|
| `historia_conquista` | 100 + 50 × nivel (150/200/250) | `ref = país`; una vez por país |
| `historia_estrella` | 30 × estrellas nuevas sobre el mejor previo | `ref = run_id` |
| `historia_repeticion` | 20 + 10 × nivel + 10 × estrellas, solo si completada y sin conquista/estrellas nuevas | `ref = run_id`; ≤ 150/día por esta razón |
| `online_victoria` | 30 | `ref = room_id`; sala `clasica`; ≥ 5 disparos totales (`ranking_min_disparos`); ≤ 10 partidas premiadas/día; ≤ 3/día contra el mismo rival |
| `online_derrota` | 8 | ídem |
| `online_artefactos` | 50 % de victoria/derrota (15 / 4) | ídem (sala `artefactos`) |
| `bonificacion_diaria` | 25,25,30,30,40,40,75 según racha 1–7 (se repite el ciclo; se reinicia al saltar un día UTC) | `daily_claims(user_id, day)` pk |
| `logro` (Fase 5) | 20–100 | una vez por logro |
| `gasto_articulo` | −precio × qty (`origen = 'gasto'`) | `idem_key` |
| `recarga` (Fase 4) | + Anclas del paquete (`origen = 'compra'`) | un pago de la pasarela, una vez |
| `reembolso`, `contracargo` (Fase 4) | − Anclas de la recarga revertida | ver §13 |
| `ajuste_admin` | ± (`origen = 'ajuste'` o `'regalo'`) | solo a mano con `service_role`; queda en el libro |

- **Tope global de ganancias:** 400 Anclas por día UTC por usuario (sin contar `bonificacion_diaria`, `recarga`, `regalo`, `reembolso` ni `ajuste`; las Anclas compradas nunca consumen el tope); lo que exceda se acredita como 0 y la respuesta lo indica (`tope_diario: true`).
- **No pagan:** derrotas de historia, partidas contra computadora, partidas online abandonadas antes del 5.º disparo total, partidas cerradas como `invalida`.
- **Ritmo objetivo:** ≈ 210 Anclas/día de un jugador regular (3 rutas ≈ 150 + 2 partidas online ≈ 38 + bonificación 25) → ≈ 45 por partida. Común ≈ 3–4 partidas, rara ≈ 6–13, épica ≈ 20–33, legendaria ≈ 90 (3–4 semanas). Primeras compras alcanzables en la primera sesión (conquistar un país da 150).
- **Sumideros:** compras y consumo de consumibles/poderes (recurrentes); fuentes acotadas por topes. Métrica de salud: emitidos/gastados 7 días ≤ 2; saldo mediano < 2 × precio de una rara.
- **Dinero real: no hasta la Fase 4 «Recargas».** Hasta entonces las Anclas solo se ganan jugando; motivos: menores y consentimiento, consumo y reembolsos por país, pasarela, impuestos y facturación, y fraude de tarjetas y cuentas falsas (Turnstile aún pendiente: hallazgo 5). **El diseño de la Fase 1 ya deja listo el camino** (libro con `origen` y referencia externa idempotente, saldo derivado, cifrado de campos sensibles, tope diario que las Anclas compradas no consumen) para que la Fase 4 solo añada paquetes, pedidos, carrito y webhook, sin migrar ni reescribir el libro. Detalle en §13.
- **Equilibrio:** cosméticos nunca afectan al juego; Historia no penaliza estrellas ni puntuación por usar artículos; online: sala `clasica` sin artículos y con ranking; sala `artefactos` con 1 artículo por jugador, visible para ambos al empezar, fuera del ranking.

### 5. Datos (`supabase/migrations/0011_artefactos.sql`, aditiva e idempotente)
RLS activo en todas; `revoke all … from public, anon, authenticated` y `grant select` solo donde se indica; ninguna política de INSERT/UPDATE/DELETE.

| Tabla | Columnas clave | Lectura del cliente |
|---|---|---|
| `item_catalog` | ver §3 | `select` de filas `active` (autenticados) |
| `wallets` | `user_id pk → auth.users on delete cascade`, `balance int check ≥ 0`, `lifetime_earned int`, `streak smallint`, `updated_at` | solo la propia |
| `wallet_ledger` | `id bigint identity pk`, `user_id`, `delta int check <> 0`, `origen`, `reason`, `ref_idx bytea` (índice ciego), `detalle jsonb` (paquete cifrado: referencia, contexto, importes en dinero real y datos del pago; ver §10), `kv smallint`, `balance_after int`, `created_at`; `unique (user_id, reason, ref_idx)` | solo las propias |
| `inventory` | `(user_id, item_id) pk`, `qty int check ≥ 0`, `acquired_at`; check `qty ≤ max_stock` por función; permanentes `qty ≤ 1` | solo el propio |
| `inventory_log` | `id bigint identity`, `user_id`, `item_id`, `delta`, `reason` (`compra`,`historia_inicio`,`historia_devolucion`,`sala_ready`,`sala_devolucion`), `ref_idx bytea`, `unique (user_id, item_id, reason, ref_idx)` | solo el propio |
| `equipment` | `(user_id, slot) pk`, `item_id`; `slot` ∈ `casco`,`estela`,`hundimiento` (cosméticos) | solo el propio |
| `purchases` | `id uuid pk`, `user_id`, `item_id`, `qty`, `unit_price`, `total`, `idem_idx bytea` (índice ciego de la `idem_key`), `detalle jsonb` (cifrado), `kv`, `created_at`, `unique (user_id, idem_idx)` | solo las propias |
| `daily_claims` | `(user_id, day date) pk`, `amount`, `streak` | solo las propias |
| `story_run_items` | `(run_id, item_id) pk`, `user_id`, `qty_declared`, `qty_used` | solo las propias |
| `room_loadouts` | `(room_id, player_id) pk`, `item_id null`, `charges_left`, `cosmetics jsonb` (solo `hundimiento` y ids de cosméticos de casco para el final) | **los dos participantes** (público por diseño: ambos ven el artículo) |

Ampliaciones: `rooms.rules text not null default 'clasica' check in ('clasica','artefactos')`; `room_shots.deflected boolean not null default false`; `match_results.rules text not null default 'clasica'`. `friends_ranking` y `ranking_datos` pasan a filtrar `rules = 'clasica'`.

**Funciones** (todas `security definer`, `set search_path = ''`, `revoke … from public, anon, authenticated`, `grant execute … to service_role`; las tablas se califican `public.`):
- `art_comprar(p_user uuid, p_item text, p_qty int, p_idem_idx bytea, p_detalle_cif jsonb) → jsonb`: (1) si existe la `purchases (user_id, idem_idx)` devuelve su resultado guardado (sin cobrar); (2) `select … from public.wallets where user_id = p_user for update`; (3) lee el catálogo (`active`, ventana de fechas), valida `p_qty between 1 and 99`, permanentes `qty = 1` y no poseído, `inventory.qty + p_qty ≤ max_stock`; (4) precio = `price × p_qty` del catálogo; saldo insuficiente → error `insufficient_funds`; (5) inserta libro (`delta = −total`, `balance_after`), actualiza saldo, hace upsert de inventario y `inventory_log`, inserta `purchases`. Todo en una transacción; los errores son códigos estables, no excepciones genéricas.
- `art_acreditar(...)`: aplica topes (global y por razón) con `for update` del `wallets`; `on conflict (user_id, reason, ref_idx) do nothing` → devuelve 0 si ya estaba; crea la fila de `wallets` si no existe.
- `art_bonificacion(p_user)`: `insert … on conflict (user_id, day) do nothing`; calcula la racha del día anterior; acredita.
- `art_equipar(p_user, p_slot, p_item)`: comprueba posesión y que el artículo sea cosmético de esa ranura; `null` desequipa.
- `art_consumir(p_user, p_item, p_qty, p_reason, p_ref) / art_devolver(...)`: descuentan o devuelven inventario con `inventory_log` único (idempotentes: repetir no vuelve a descontar ni devolver).
- `historia_registrar_fin` (nueva versión, misma firma ampliada con `p_usados jsonb`): además de cerrar y actualizar progreso, **en la misma transacción** acredita Anclas, registra `story_run_items.qty_used` y devuelve los consumibles declarados y no usados. Cierre/abandono sin `fin` válido: `invalidar_en_curso` devuelve también lo declarado (ver §6).
- `rooms_save` (nueva versión): el payload admite `new_loadouts` (artículo y cosméticos declarados en `ready`), `item_events` (cargas consumidas) y `rewards`; descuenta el artículo al declararlo con `art_consumir(..., 'sala_ready', room_id)` y, si la sala acaba o expira sin haber pasado a `battle`, `expire_rooms()` y la transición `abandon` llaman a `art_devolver(..., 'sala_devolucion', room_id)`. Se acredita el premio al `game_over`.
- Mantenimiento: `art_conciliar()` (saldo = suma del libro, inventario = suma del log, ningún saldo negativo) y job `pg_cron` diario que escribe un contador en `art_metricas` si hay discrepancias.

### 6. API `api/artefactos/[accion].ts` (todas con JWT; errores `{ error: { code, message } }` como el resto)

| Acción | Método | Cuerpo / query | Respuesta |
|---|---|---|---|
| `catalogo` | GET | `?kind=&mode=&rarity=` | `{ items: [{ id, kind, name_es, desc_es, rarity, price, modes, permanent, max_stock, owned, equipped, available }] }` |
| `inventario` | GET | | `{ items: [{ item_id, qty }], equipment: { casco, estela, hundimiento } }` |
| `saldo` | GET | | `{ balance, earned_today, daily_cap, streak, can_claim }` |
| `comprar` | POST | `{ item_id, qty, idem_key }` (uuid del cliente) | `{ ok, item_id, qty, total, balance, owned, replay }` (`replay: true` si ya existía la clave) |
| `equipar` | POST | `{ slot, item_id \| null }` | `{ equipment }` |
| `bonificacion` | POST | | `{ amount, streak, balance }` o `409 already_claimed` |
| `historial` | GET | `?cursor=` | `{ movements: [{ delta, reason, created_at, balance_after }], next_cursor }` (20 por página) |

Se ignora cualquier `price`, `balance` u otro campo enviado (el validador rechaza claves desconocidas con `invalid_request`). Errores nuevos: `insufficient_funds` 402, `item_not_found` 404, `item_unavailable` 409, `max_stock_reached` 409, `already_owned` 409, `already_claimed` 409, `slot_mismatch` 400, `not_owned` 403, `daily_cap` (no es error: aviso en la respuesta), `items_not_allowed` 409 (sala clásica), `loadout_invalid` 422 (equipo fuera de límites), más los existentes `unauthenticated`, `invalid_request`, `rate_limited` con `retry_after_s`.

**Límites:** `comprar` 20/minuto y 200/día por usuario (contando filas de `purchases`, patrón de `historia`); por IP (hash con sal `AUTH_IP_SALT`, `limite_intentos.ts`) 60 peticiones de compra/minuto; cuerpo ≤ 2 KB. `bonificacion` 1/día por restricción. Lecturas con `Cache-Control: no-store` (ya en `vercel.json`).

**Integración en historia** (`api/_lib/historia/servicio.ts`):
- `inicio { country, equipo?: [{ item_id, qty }] }`: valida con `equipo.ts` (límites, solo `modes ∋ 'historia'`, posesión), descuenta con `art_consumir(..., 'historia_inicio', run_id)` y crea `story_run_items`, **en la misma transacción que `crear_run`** (nueva función `historia_iniciar(p_user, p_country, p_level, p_seed, p_equipo jsonb)` que sustituye al insert; mantiene el índice único de partida en curso). Sin `equipo` el comportamiento es idéntico al actual.
- `fin { run_id, eventos, carril, usos?: [{ t, item, x?, y? }] }`: `usos` tiene tope de 40 elementos, `t` creciente en `[0, ruta + prórroga]`, ids ⊆ lo declarado. `simular({ semilla, nivel, disparos, carriles, equipo, usos })`: el motor rechaza (lanza → `invalida`) un uso sin existencias, fuera de enfriamiento, o de un poder ya usado; aplica los efectos con tiempos deterministas (`dt_s`); recogibles de la Fase 0 se generan de la semilla. La puntuación/estrellas no se alteran por artículos.
- Cierre: devuelve los consumibles declarados y no usados (`art_devolver`) para `completada` y `derrota` y para el cierre voluntario sin completar (`invalida` con 200); **no** los devuelve si se rechaza por trampa (422). `invalidar_en_curso` (nuevo `inicio` o partida abierta > ruta + 15 min) también devuelve lo no usado (no hay `usos` verificados, por tanto se devuelve todo): no hay ventaja informativa en abandonar porque la semilla ya se conoce desde `inicio`.
- Respuesta de `fin` añade `anclas: { ganados, tope_diario, balance }`.
- Sin sesión: el modo historia sigue jugándose localmente con recogibles, sin tienda ni equipo.

**Integración en salas** (`api/_lib/rooms/`):
- `create`/`challenge` aceptan `{ rules?: 'clasica' | 'artefactos' }` (por defecto `clasica`); `join` devuelve `rules`; `state` incluye `rules` y `loadouts` públicos.
- `ready { code, ships, item? }` → `submit_fleet` (puro) valida flota y `loadout` (`desvio` solo si `rules = 'artefactos'`, 1 artículo, posesión). El adaptador añade `new_loadouts` al payload de `rooms_save` y el descuento ocurre dentro del mismo guardado atómico; si pierde la carrera por `rev`, se reintenta como hoy (`mutar`).
- `shoot` aplica `src/engine/artefactos/desvio.ts` dentro de la transición pura: entrada (flota del defensor, disparos previos del tirador, `charges_left`, `rng`) → `{ cell_real, deflected, charges_left }`; la transición registra `room_shots` con la casilla **real** y `deflected = true`, decrementa `charges_left` (en `room_loadouts`) y emite el evento. Todo viaja en el mismo `rooms_save` (la fila de `room_shots` y el `charges_left` se confirman o se revierten juntos).
- Evento `shot_resolved` añade `deflected?: true`. Evento nuevo `loadout_declared { player_id, item_id | null }` en `ready` (ambos lo ven antes del primer disparo). El cliente del tirador conoce la casilla apuntada (la envió); el del defensor recibe el mismo evento.
- Rematch: el artículo no se arrastra; cada revancha vuelve a declarar y a descontar.
- Contra computadora: `src/engine/game.ts` se amplía de forma opcional (`options.practice_items`); sin servidor, sin saldo, sin consumo: ver §8.

### 7. Desvío de misil: semántica exacta (motor puro `desvio.ts`)
Entrada: tablero del defensor (casillas de buque y casillas ya disparadas por ese tirador), casilla apuntada `X`, `charges_left`, `rng`, y las casillas ya resueltas antes en el mismo turno (ráfaga).
1. Si `charges_left = 0` o `X` no es casilla de buque del defensor, o `X` ya fue disparada → resolución normal (`already_shot` sigue siendo error; **un disparo repetido no gasta carga**).
2. Candidatas `C` = casillas del tablero que **no** son buque del defensor, **no** han sido disparadas por el tirador (incluye las de disparos anteriores de la ráfaga) y `≠ X`. Si `C` está vacía → resolución normal.
3. `X'` = elemento de `C` elegido uniformemente con `rng`. Resultado: `water` en `X'`, `deflected = true`, `charges_left − 1`.
4. `X` **no** se marca como disparada: si se marcara, el buque no podría hundirse y la partida no terminaría; el tirador puede volver a disparar a `X` (y entonces, si no quedan cargas, impacta; con cargas, se vuelve a desviar).
5. Cuenta como un disparo fallado (precisión) y consume el turno (online) o 1 de los disparos de la ráfaga (cpu).
- **Contra computadora:** si la IA enemiga es la tiradora, el mismo motor; la IA trata el resultado como agua en `X'` y su mapa de probabilidad (`enemy_ai.ts`) no marca `X` como descartada; su memoria/aprendizaje (`memory.ts`, `learning.ts`) **no** guarda partidas de práctica con artículos para no contaminar lo aprendido (flag `practice` en la bitácora).
- **Online:** aleatoriedad del servidor (`deps.rng()`), registrada solo como la casilla real; no es reproducible por el cliente.
- **Fuga de información (aceptada y acotada):** el tirador aprende un bit (X está ocupada). Un impacto normal entregaría ese bit más daño; por eso y por la visibilidad previa del artículo se considera equitativo. El defensor no recibe información nueva. Alternativa descartada: ocultar el desvío mostrando solo agua en `X'` (el tirador no distinguiría un desvío de un fallo y se le haría creer mentira); alternativa descartada: marcar `X` como agua (rompe el fin de la partida).
- **Versus local:** fuera de la v1.

### 8. Contra computadora (local)
- No hay servidor ni saldo en ese modo. **Decisión:** «práctica»: el jugador puede equipar cualquier artículo de `modes ∋ 'cpu'` que **posea** (el cliente lee su inventario) y usarlo sin consumirlo; no gana Anclas ni progreso. Así no se puede inflar la economía manipulando el cliente (no hay nada que manipular) y los artículos tienen sentido de «probar antes de llevar a online». Sin sesión: sin artículos (se ven los cosméticos por defecto).
- Alternativa descartada A: consumir del inventario por una llamada al servidor al empezar (añade fricción y no se puede verificar el uso). Alternativa descartada B: dar Anclas por partidas contra computadora (el cliente podría fabricarlas).
- Cosméticos sí se aplican a la flota 3D y a la escena de historia aunque el modo sea local.

### 9. Cliente
- Ruta nueva `artefactos` en `src/online/app/OnlineApp.tsx` (botón `online-menu-artifacts` en el menú) y chip de saldo; carpeta `src/online/artefactos/` (`artefactos_api.ts`, `mock_artefactos_api.ts`, `ArtefactosPage.tsx`, `TiendaGrid.tsx`, `ItemCard.tsx`, `ItemPreview.tsx`, `InventarioPage.tsx`, `MiEquipo.tsx`, `use_artefactos.ts`, `types.ts`), con el patrón de dobles de `friends/` y `ranking/`.
- Vista previa: `ItemPreview` monta el canvas de `src/components/Fleet3D.tsx` con el cosmético aplicado (material/color/estela como parámetros de la escena; recursos locales, sin CDN); respaldo 2D sin WebGL. Se destruye al cerrar (liberación de recursos como `escena3d.ts`).
- «Mi equipo»: componente reutilizado en `src/components/historia/HistoriaApp.tsx` (tras elegir país, antes de `inicio`) y en `OnlineRoom.tsx` (antes de `ready`, solo si `rules = 'artefactos'`).
- Contratos de datos del cliente tipados; mensajes de error en español mapeados por código (como `friends_api.ts`).

### 10. Seguridad y antifraude
- **Cliente solo lee**; ninguna política de escritura; `anon` sin acceso. Prueba obligatoria (patrón de `fase_historia.mjs`): un usuario no lee ni modifica `wallets`, `wallet_ledger`, `inventory`, `purchases` de otro; no puede insertar ni actualizar las suyas; `anon` nada; el catálogo inactivo no es visible; `room_loadouts` visible solo para los participantes.
- **Doble gasto y carreras:** `wallets` bloqueado con `for update` en cada operación; `check (balance >= 0)` como red de seguridad; `unique (user_id, idem_idx)`; dos compras concurrentes con saldo para una → una gana y la otra `insufficient_funds`; la misma clave concurrente → una sola cobra y la otra devuelve el resultado guardado.
- **Manipulación de precio/saldo:** el cuerpo no incluye precio; el servidor lee el catálogo dentro de la función; campos desconocidos rechazados; `qty` entera 1–99; sin números negativos ni exponentes.
- **Replays:** recompensas únicas por hecho (restricción en el libro); `fin` solo cierra una vez (`status = 'en_curso'` en la función); cargas de Desvío dentro de `rooms_save` con `rev`; un `ready` repetido no vuelve a descontar (`inventory_log` único por sala).
- **Granjas y cuentas falsas:** tope diario global (400), tope de repeticiones (150), ≤ 10 partidas online premiadas y ≤ 3 contra el mismo rival por día, mínimo de 5 disparos, 0 por derrotas de historia y por contra computadora; Turnstile en el registro (cierra el hallazgo 5) como requisito de salida de la Fase 1; sin transferencias entre cuentas.
- **Límites:** por usuario (filas) y por IP (hash con sal); cuerpos pequeños; 429 con `retry_after_s`.
- **Auditoría:** el libro y `inventory_log` son la pista (quién, cuánto, por qué, referencia); `art_conciliar()` diario; el administrador solo usa `ajuste_admin` por `service_role`, que también queda registrado.
- **Privacidad:** sin PII; métricas agregadas sin `user_id`; Sentry y los registros usan el **seudónimo de trazabilidad** (`seudonimo_usuario`), no el id real, para todo lo nuevo (el `scrub` existente de Sentry se amplía, sin tocar lo ya desplegado); `on delete cascade` borra saldo, libro, inventario, compras y equipo con la cuenta (se retiene solo el agregado anónimo); sin cookies nuevas; `room_loadouts` solo contiene lo que ambos jugadores deben ver.
- **Mapa a `ANALISIS_SEGURIDAD.md`:** claves/hash: sin cambios; backend: validación en servidor de cada acción; sesión: JWT en cada acción, identidad solo de `auth.uid()`; exposición: sin secretos nuevos en el navegador (la pasarela de la Fase 4 usa claves secretas solo en el servidor); CORS/CSP: sin dominios nuevos; hallazgos 5 (Turnstile) y 6 (bloqueo de cuentas) influyen en el abuso; hallazgo 7 (JWT vigente 1 h): una sesión revocada puede comprar hasta 1 h con el saldo existente (aceptado, la fuga está acotada al saldo).

#### Cifrado de campos y trazabilidad (regla de seguridad del dueño)
Regla literal: «en el código no pueden ir identificadores ni nada que exponga datos sensibles de los usuarios, ni transacciones; todo debe estar cifrado y difícil de descifrar; si necesitas cifrar, haz una función con el identificador del usuario y datos del mismo usuario para poder crear un vector entre trazabilidad y evitar que sea de fácil detección; y que no dañe nada de lo que se tiene actualmente.» Se cumple así (módulo `api/_lib/cifrado/`, lo implementa la coordinación; esta propuesta lo consume como **contrato**):

- **Contrato del módulo:** `cifrar_para_usuario(user_id, proposito, datos) → paquete`, `descifrar_para_usuario(user_id, proposito, paquete) → datos`, `seudonimo_usuario(user_id, proposito) → texto`. Supuestos que la coordinación debe confirmar: (i) el `paquete` es JSON serializable `{ v, kv, n, c }` (versión de formato, versión de clave, nonce y texto cifrado con etiqueta) y cabe en una columna `jsonb`; (ii) `proposito` admite una cadena libre de la forma `tipo.subtipo[:referencia]`, que se incorpora al `info` de HKDF y al AAD; (iii) `seudonimo_usuario` con un `proposito` que lleve la referencia sirve también como **índice ciego** (HMAC determinista); si no se admite, se pide una función hermana `indice_ciego(user_id, proposito, valor)`.
- **(a) Cifrado de campo AES-256-GCM** con nonce aleatorio de 96 bits **único por cifrado** (nunca derivado de datos del usuario; reutilizar un nonce con la misma clave rompe GCM).
- **(b) Clave por usuario derivada con HKDF-SHA-256** desde la clave maestra `CIFRADO_MAESTRA` (variable de entorno **solo del servidor**, nunca en el repositorio, ni en `vercel.json`, ni en el navegador); `info` = id del usuario + propósito + versión de clave. El id y los datos del usuario son **contexto, no secreto**: sin la maestra no se puede descifrar.
- **(c) AAD** = identificador del usuario + propósito (incluye el tipo y la referencia del registro). Un registro copiado a otra fila o a otro usuario **no descifra**: ese es el «vector de trazabilidad».
- **(d) Seudónimo estable por usuario** con HMAC-SHA-256 (clave derivada con otro propósito) para correlacionar movimientos, pedidos y registros sin exponer el id real: en logs, Sentry y métricas internas de lo nuevo.
- **(e) Versionado y rotación:** campo `kv` en cada paquete y en cada fila; la maestra `kv` actual cifra, las anteriores solo descifran; rotar = añadir una versión nueva y recifrar de forma perezosa o por lote, sin romper datos viejos.
- **(f) Nada sensible fuera:** ni ids de usuario, correos, saldos, importes ni transacciones en logs, mensajes de error, capturas, telemetría, pruebas con datos reales ni código fuente. Pruebas y fixtures usan datos sintéticos generados en tiempo de ejecución, nunca uuid ni importes reales escritos en el repositorio.
- **(h) Aditivo:** lo existente (salas, chat, ranking, historia, sesión, perfiles) **no se cifra de nuevo ni se migra**; solo lo nuevo (`wallet_ledger`, `wallets` auxiliares, `purchases`, `recarga_*`). Los endpoints actuales no cambian de forma.

Qué se cifra y qué no (decisión de ingeniería, a confirmar por el dueño):

| Dato | En la base | Motivo |
|---|---|---|
| Referencias (partida, sala, pago, `idem_key`), contexto del movimiento, importe y moneda reales, datos del pago, notas, país de cobro | **Cifrado** (`detalle` con `kv`) y, para unicidad, **índice ciego** (`ref_idx`, `idem_idx`) | Es lo que identifica transacciones; no hace falta consultarlo en SQL |
| `delta`, `balance`, `balance_after` (enteros de Anclas) | **En claro, solo en la base** | La base debe aplicar `check (balance >= 0)`, `for update` y `sum(delta)` de forma atómica; cifrarlos obligaría a sacar el saldo de la transacción SQL y perder la garantía contra doble gasto. Quedan protegidos por RLS, no viajan a logs ni al código y no llevan referencias en claro |
| `user_id` en filas | En claro | Necesario para RLS y `on delete cascade` (es el id interno que ya usa el resto del sistema) |

Se consideró cifrar también los saldos y mover el control de saldo a la aplicación (serializable con bloqueo propio): descartado por riesgo de doble gasto; queda como pregunta abierta.
- **Qué NO cubre:** quien controle a la vez la clave maestra y la base de datos puede descifrar todo; un servidor comprometido en ejecución tiene acceso a la clave en memoria; los enteros de saldo en claro (ver tabla); ataques de canal lateral o de disponibilidad; la pasarela de pago, que guarda sus propios datos. Tampoco protege lo que ya existe (queda como estaba).
- **Gestión de la clave maestra:** (1) generación: 32 bytes aleatorios de un generador criptográfico (p. ej. `crypto.randomBytes(32)`) codificados en base64, creada una vez por entorno (QA y producción **distintas**) y guardada solo como variable de entorno cifrada de Vercel; (2) acceso: solo la persona dueña del proyecto; no se imprime ni se envía por chat; (3) rotación: anual o ante sospecha, con el procedimiento de `kv` de (e); (4) copia de seguridad: una copia offline en un gestor de contraseñas del dueño, separada de la copia de la base; **perderla significa perder los campos cifrados** (el saldo y el inventario siguen funcionando, pero se pierde el detalle de movimientos); (5) la clave de QA nunca se usa en producción.
- **Pruebas obligatorias:** ida y vuelta; el mismo texto produce paquetes distintos (nonce único); un paquete copiado a otro usuario o con otro propósito **no** descifra; una etiqueta alterada falla; datos de una `kv` anterior descifran tras rotar; sin `CIFRADO_MAESTRA` el servidor se niega a arrancar las acciones de artefactos (falla cerrada, sin valor por defecto); una prueba que recorre el repositorio y los registros de la suite buscando uuid, correos y secretos en claro; suite existente sin cambios.

### 11. Pruebas, métricas y telemetría
- Unitarias (Playwright unit, `tests/unit/`): `desvio.spec.ts` (casos: casilla vacía, buque, ya disparada, sin candidatas, ráfaga con exclusión, determinismo con `rng` fijo, distribución uniforme), `elementos.spec.ts` (cada poder), `equipo.spec.ts` (límites), `economia.spec.ts` (topes, racha), `artefactos_servicio.spec.ts` (con dobles), `api_rutas_vercel.spec.ts` (9 funciones), `cifrado_artefactos.spec.ts` (uso del módulo de cifrado con claves de prueba).
- PGlite (`tests/online/artefactos.spec.ts`): migración idempotente; RLS con tres identidades + anon; compra, idempotencia, saldo insuficiente, `max_stock`, permanentes; libro inmutable y conciliación; unicidad de recompensas; `historia_registrar_fin` con premio y devolución; `rooms_save` con loadout y reversión; limitación de PGlite (una conexión): la concurrencia real se prueba en QA real.
- E2E (`tests/e2e/`): tienda/compra/equipar con API simulada, 390 px sin desborde, teclado, `prefers-reduced-motion`, sesión caducada, estados vacío/error; sala «artefactos» con dos navegadores (declaración visible, Desvío desvía y ambos ven el evento).
- QA real (`scripts/qa_real/fase_artefactos.mjs`, usuarios `qa_*` desechables; máx. 10 partidas reales de batalla clásica según el flujo del dueño): compras concurrentes (20 en paralelo con saldo para 3), idempotencia, precio manipulado, `qty` hostil, equipar ajeno, `fin` con `usos` inventados, doble `fin`, rematch, limpieza.
- QA de seguridad (BS-QA-seguridad-online): `fase_artefactos_seguridad.mjs` (fuzzing de `comprar`/`equipar`/`ready.item`, fuga de flota con Desvío, RLS, enumeración de ítems, límites, SQL de las funciones).
- Métricas (tabla `art_metricas(day, metric, item_id null, value)` incrementada por las funciones, sin `user_id`): `compras`, `anclas_emitidos`, `anclas_gastados`, `desvios_activados`, `salas_artefactos`, `salas_clasicas`. Vistas de salud y alertas descritas en §4.

### 12. Riesgos
| Riesgo | Mitigación |
|---|---|
| Inflación de Anclas | Topes diarios, sumideros recurrentes, precios ajustables, métrica emitidos/gastados |
| Pay-to-win | Sin dinero real hasta la Fase 4 (y después sin ventaja en clásicas ni ranking); opt-in por sala; 1 artículo; visible; fuera del ranking |
| Granjas (bots/cuentas falsas) | Turnstile; topes por usuario y pareja; 0 por derrotas/cpu; sin transferencias |
| `rooms_save` se vuelve frágil | Cambios aditivos al payload, pruebas de reversión y de rematch, Fase 3 solo tras cerrar Fase 1 |
| Desalineación con Fase 0 | Constantes importadas del motor; ids idénticos; tarea 0.1 de acuerdo de contrato |
| Fuga de 1 bit con Desvío | Documentada, artículo visible de antemano, 2 cargas |
| Límite de 12 funciones | Una sola función nueva (9/12), también con la Fase 4; quedan 3 libres |
| Fuga o pérdida de la clave maestra | Variable solo de servidor, QA ≠ producción, copia offline, rotación con `kv`, falla cerrada sin clave |
| Contracargos y fraude con dinero real (Fase 4) | Verificación por consulta a la pasarela, límites, deuda en el saldo, bloqueo tras reincidencia, revisión legal |
| Daño a lo existente | Cambios aditivos; nada existente se cifra ni migra; suite de 255 pruebas obligatoria en cada fase |
| Cosméticos pesados en móvil | Recursos empaquetados pequeños; medir FPS ≥ 30 (patrón de 6.3 de historia) |

### 13. Fase 4 · Recargas (carrito de Anclas con dinero real)
Plan del dueño: más adelante las Anclas podrán **comprarse con dinero real** mediante un carrito de «recargas» con verificación de cada recarga. La Fase 4 **añade** tablas, acciones y un webhook; no modifica el libro (§2).

**Paquetes y precios** (la tabla `recarga_paquetes(id, anclas, bonus_pct, precio_minor, moneda, activo)` es la única fuente de precio; los importes son **orientativos** hasta decidir país y moneda):

| Paquete | Anclas | Precio orientativo | Nota |
|---|---|---|---|
| Marinero | 500 ⚓ | US$ 1,99 | alcanza una rara |
| Contramaestre | 1 300 ⚓ | US$ 4,99 | +8 % |
| Capitán | 3 000 ⚓ | US$ 9,99 | +20 % |
| Almirante | 7 000 ⚓ | US$ 19,99 | +40 % |

Reglas: sin cajas aleatorias; los paquetes solo dan Anclas (los artículos se siguen comprando con Anclas); precios en moneda local por país con impuestos incluidos; bonificaciones fijas y visibles.

**Carrito y checkout:** pantalla «Recargar» (paquete → resumen → «Pagar»). El servidor crea un **pedido** y devuelve la URL de pago **alojada por la pasarela** (Checkout/Preferencia hospedado: los datos de tarjeta nunca tocan nuestro dominio → alcance PCI mínimo y sin cambios de CSP; la redirección es navegación, no `connect-src`). El cliente nunca informa que «ya pagó».

**Pasarela (comparación orientada a Latinoamérica; verificar en el momento de decidir disponibilidad por país, comisiones e impuestos vigentes):**

| | Stripe Checkout | Mercado Pago (Checkout Pro) | PayPal |
|---|---|---|---|
| Cobertura LatAm | Parcial: depende del país donde esté constituido el vendedor | Muy buena en AR, BR, MX, CL, CO, PE, UY | Amplia, pero con menos métodos locales |
| Métodos locales | Tarjetas y algunos locales | Tarjetas, efectivo, transferencia, cuotas, billetera | Cuenta PayPal y tarjetas |
| API y webhooks | Excelente; firma `Stripe-Signature` | Buena; notificación + consulta del pago por id; firma `x-signature` | Correcta; verificación por API |
| Modo de pruebas | Sí (claves de prueba y CLI) | Sí (usuarios y tarjetas de prueba) | Sí (sandbox) |
| Comisión | Porcentaje + fija por cobro, varía por país | Porcentaje que sube con cuotas y métodos locales | Porcentaje + fija, suele ser la más alta; tarifa extra por divisa |
| Disputas | Contracargo con evidencia, bien documentado | Contracargo con evidencia | Protección al comprador fuerte |
| Impuestos | Opción de cálculo automático en algunos países | Retenciones según país | El vendedor los gestiona |

**Recomendación:** si el público es mayoritariamente latinoamericano o el titular está en LatAm, **Mercado Pago** como pasarela principal (métodos locales y cuotas); **Stripe** si el titular está en un país donde se pueda abrir con tarjetas. Se programa contra un puerto `pasarela` (`crear_pedido`, `verificar_pago`, `reembolsar`) para cambiar de proveedor sin tocar el libro. Se pregunta al dueño país y moneda de cobro.

**Datos** (migración `0014_recargas.sql`, RLS de solo lectura propia, escrituras solo por `service_role`): `recarga_paquetes`; `recarga_pedidos(id uuid pk, user_id, paquete_id, anclas int, estado, pasarela, ref_externa_idx bytea unique, detalle jsonb cifrado, kv, creado_at, actualizado_at)` con `estado` ∈ `pendiente | pagado | fallido | reembolsado | contracargo | expirado`; `recarga_eventos(id, pedido_id, tipo, evento_idx bytea unique, creado_at)` para deduplicar webhooks; `terminos_aceptados(user_id, version, aceptado_at)`; `wallets.deuda int not null default 0 check (deuda >= 0)`.

**API** (en la misma función `api/artefactos/[accion].ts`; 9/12 se mantiene): `recargas` (GET paquetes), `recarga_crear` (POST, JWT, `{ paquete_id, idem_key }` → `{ pedido_id, url }`), `recarga_estado` (GET, JWT, `?pedido_id`), `recibos` (GET, JWT), `webhook` (POST, **sin JWT; autenticado por firma**), `conciliar` (GET, protegido por `CRON_SECRET`, lo llama Vercel Cron una vez al día, compatible con Hobby).

**Verificación SIEMPRE en el servidor:**
1. El webhook valida la **firma** con el secreto del webhook; además, aunque la firma sea válida, el servidor **consulta a la API de la pasarela** el pago por su id con la clave secreta y compara importe, moneda, estado `approved` y la referencia del pedido. Solo con eso pasa a `pagado`. (La consulta directa también evita depender del cuerpo crudo del webhook.)
2. **Idempotencia y reintentos:** `recarga_eventos.evento_idx` único; el pedido solo puede pasar a `pagado` una vez; la acreditación usa `unique (user_id, reason, ref_idx)` con el id de pago como referencia; la pasarela reintenta hasta recibir 2xx, así que el webhook responde 200 ante duplicados y 5xx solo ante fallos transitorios; eventos fuera de orden se resuelven consultando el estado real.
3. **Acreditación atómica:** una función `art_recargar(p_pedido, ...)` en una sola transacción: bloquea pedido y saldo, comprueba `estado = 'pendiente'`, inserta el movimiento (`origen = 'compra'`), actualiza saldo y pedido. Si algo falla, nada queda a medias y el webhook se reintenta.
4. **Reembolso y contracargo:** pedido a `reembolsado` o `contracargo`; se inserta un movimiento negativo (`origen = 'reembolso'` o `'ajuste'`, motivo `contracargo`) por las Anclas de ese pedido **hasta el saldo disponible**; si ya se gastaron, el faltante queda en `wallets.deuda`; mientras haya deuda, no se puede recargar ni comprar artículos y las Anclas ganadas pagan primero la deuda; los artículos ya adquiridos **no se retiran** (evita romper partidas y equipos), salvo abuso comprobado (≥ 2 contracargos: recargas bloqueadas y revisión manual). Todo queda en el libro.
5. **Recibos:** la pasarela envía su recibo al correo que el comprador escribe en su página de pago (no guardamos correos: las cuentas usan correo técnico); en la app, «Historial de recargas» muestra fecha, paquete, importe, estado y referencia corta (descifrados al vuelo para su dueño). Factura fiscal si lo exige el país del titular.
6. **Antifraude y límites:** máx. 3 recargas por día y 5 pendientes, tope por día (US$ 50) y por mes (US$ 200), primera recarga solo tras 24 h de antigüedad de la cuenta y de haber jugado, un pedido pendiente expira a los 60 min, límites por IP con hash y por usuario, reglas antifraude de la pasarela activadas (3-D Secure/Radar o equivalente), bloqueo tras contracargos. Las Anclas compradas no consumen el tope de ganancias y no cambian el ranking (solo salas «clásicas», sin artículos).
7. **Menores y legal:** las recargas exigen aceptar los **Términos de recarga** (mayor de edad o autorización de madre/padre/tutor), guardando solo versión y fecha de aceptación; sin datos de edad ni de tarjeta en nuestra base. Documentos mínimos: Términos y condiciones (moneda virtual sin valor monetario ni canjeable, sin reembolso de Anclas gastadas), Política de privacidad (qué se guarda, cifrado, la pasarela como encargada), Política de reembolsos (por defecto: dentro de 14 días y solo las Anclas no gastadas, sin perjuicio de la ley de consumo del país), Aviso de contacto. **Requiere revisión de un abogado** del país del titular.
8. **Impuestos:** IVA/VAT o equivalente sobre servicios digitales según el país del titular y del comprador; precios con impuestos incluidos; apoyarse en el cálculo de la pasarela y en un contador; registrar el desglose cifrado en el pedido.
9. **Conciliación diaria:** `conciliar` compara los pagos del día en la pasarela con `recarga_pedidos` y el libro: pago aprobado sin pedido `pagado` → se acredita (webhook perdido); pedido `pagado` sin movimiento → alerta; saldo ≠ suma del libro → alerta. Resultado como contador en `art_metricas`, sin datos personales.
10. **Secretos:** `PASARELA_SECRET`, `PASARELA_WEBHOOK_SECRET`, `CRON_SECRET` y `CIFRADO_MAESTRA` solo en variables de entorno del servidor (QA con claves de prueba, producción con claves reales); jamás en el repositorio, el navegador ni los registros.
11. **Pruebas:** con la pasarela en **modo de pruebas** (tarjetas y usuarios de prueba); webhooks simulados con firma (válida, inválida, repetida, fuera de orden, importe alterado, moneda distinta); caída del webhook y recuperación por conciliación; contracargo con saldo suficiente e insuficiente; doble clic en pagar; pedido expirado que se paga tarde. Sin pagos reales en CI.

## Plan de migración
`0011_artefactos.sql` (y `0014_recargas.sql` en la Fase 4) primero en QA (rama `main-online`), aditiva: tablas nuevas, columnas con `default` en `rooms`, `room_shots` y `match_results`, nuevas versiones de funciones con `create or replace` y firmas compatibles. Se siembra el catálogo con un bloque `insert … on conflict (id) do update` (los precios se cambian con otra migración o con `ajuste` manual por `service_role`). Reversión: las columnas nuevas se ignoran sin dañar; la API se retira quitando la función. La base se comparte entre QA y producción: no se aplica a producción hasta que el dueño lo pida.
