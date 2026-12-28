# Artefactos · marketplace de objetos para tu flota

Estado: **propuesta v1.1 para decisión del dueño** (2026-12-27; v1.1: moneda «Anclas», fase de Recargas con dinero real y regla de cifrado). Solo documentación: no hay código, migraciones ni pruebas todavía.
Especificación formal (OpenSpec): `openspec/changes/artefactos-marketplace/` (`proposal.md`, `design.md`, `specs/*/spec.md`, `tasks.md`). Este documento es el resumen legible; ante duda manda `design.md`.

## 1. Visión

Una pestaña **«Artefactos»** que aparece al iniciar sesión (menú online y portada) donde se gastan **Anclas** (moneda virtual ganada jugando) en objetos para la flota:

- **Cosméticos**: pinturas, camuflajes, estelas y efectos de hundimiento. Nunca afectan al juego.
- **Poderes elementales** (fuego, hielo, rayo, corrosión) para atacar en el modo historia.
- **Consumibles**: Reparación (botiquín de casco), Radio (ráfaga de misiles) y Escudo, que se llevan equipados al inicio de la ruta.
- **Defensivos de partida**: «Desvío de misil» para batallas contra computadora y online.

Objetivos: (1) dar un motivo para volver y una meta tras cada partida; (2) enriquecer el modo historia sin romper su honestidad; (3) añadir artículos a las batallas sin convertirlas en «gana quien más compró»; (4) hacerlo **sin salir del plan gratuito** (Vercel Hobby, 12 funciones; hoy hay 8) y con el servidor como única autoridad, igual que historia y salas.

Sirve a: jugadores de historia (progreso y poder opcional), jugadores online entre amigos (personalización y partidas «con artefactos» opt-in), jugadores casuales (cosméticos y práctica contra la computadora).

**No se hace en la v1:** dinero real (llegará en la Fase 4 «Recargas»); cajas sorpresa/loot boxes (todo se compra directo con precio visible); intercambio o regalo entre jugadores; subastas; artículos de ventaja en el ranking; artículos en el versus local de 2–4 personas (comparten pantalla y no se puede ocultar nada); animaciones de estela fuera de WebGL; mercado entre jugadores; cosméticos hechos por usuarios.

## 2. Encaje con lo que ya existe

| Pieza | Hoy (verificado en el repo) | Qué cambia |
|---|---|---|
| Historia | `api/historia/[accion].ts` (`inicio`, `fin`, `progreso`); servidor reejecuta `simular_ruta` con `src/engine/historia/`; `historia_registrar_fin()` cierra en una transacción | `inicio` acepta `equipo`; `fin` acepta `usos`; la misma función SQL (versión nueva) paga Anclas y devuelve consumibles no usados |
| **Fase 0 (otro agente)** | Rama `feature/historia-recompensas`: **recogibles en la ruta** (vidas y objetos como «Radio» que dispara una ráfaga de misiles; no se compran) | Los objetos **Radio** y **Reparación** son los mismos ids y el mismo efecto del motor: aquí solo se añade la vía «comprado y equipado al inicio». La tienda **importa** las constantes del motor; no las duplica |
| Salas online | `api/rooms/[accion].ts`; `shoot` valida y resuelve en `room_state.ts`; todo se guarda con `rooms_save` atómico (versión `rev`); eventos `shot_resolved` por Realtime | `ready` declara el artículo; el efecto se resuelve dentro de `shoot` y se guarda en el mismo `rooms_save`; sala con regla `rules = 'artefactos'` |
| Ráfagas clásicas | `src/engine/power_ups.ts` (ráfaga de 3 disparos, solo contra computadora) | Se mantiene intacta; Desvío se define también para ráfagas |
| Funciones Vercel | 8: `account`, `salud`, `auth`, `chat`, `friends`, `historia`, `matches`, `rooms` | **+1**: `api/artefactos/[accion].ts` → 9 de 12 |
| Migraciones | `0001`–`0010` | `0011_artefactos.sql` (aditiva) |

## 3. Catálogo inicial (17 artículos)

Precios en Anclas (⚓). «Uso» = permanente (se compra una vez) o consumible (se gasta). Detalle de parámetros y reglas en `design.md` §3.

| # | Artículo | Categoría | Rareza | ⚓ | Tipo | Modos | Efecto resumido |
|---|---|---|---|---|---|---|---|
| 1 | Pintura «Carbón» | Cosmético | Común | 150 | Perm. | todos | Casco gris oscuro |
| 2 | Pintura «Coral real» | Cosmético | Común | 150 | Perm. | todos | Casco coral y blanco |
| 3 | Camuflaje «Niebla del norte» | Cosmético | Rara | 600 | Perm. | todos | Patrón gris-azul |
| 4 | Camuflaje «Arrecife» | Cosmético | Rara | 600 | Perm. | todos | Patrón turquesa-arena |
| 5 | Estela «Espuma dorada» | Cosmético | Rara | 500 | Perm. | historia, tu flota 3D | Estela dorada tras el barco |
| 6 | Estela «Aurora» | Cosmético | Épica | 1 500 | Perm. | historia, tu flota 3D | Estela de luz verde-violeta |
| 7 | Hundimiento «Géiser» | Cosmético | Rara | 600 | Perm. | todos (lo ve el rival) | Columna de agua al hundirse un buque |
| 8 | Hundimiento «Fuegos artificiales» | Cosmético | Épica | 1 500 | Perm. | todos (lo ve el rival) | Salvas de colores al hundirse |
| 9 | Estilo «Fantasma de plata» | Cosmético | Legendaria | 4 000 | Perm. | todos | Pintura + estela + hundimiento a juego |
| 10 | Munición incendiaria 🔥 | Poder elemental | Rara | 400 | Consum. | historia; **cpu** (variante) | Quemadura: 1 de daño/s durante 3 s por impacto, 12 s activa |
| 11 | Ola de hielo ❄️ | Poder elemental | Rara | 400 | Consum. | historia | Todo lo visible a 50 % de velocidad 6 s |
| 12 | Rayo ⚡ | Poder elemental | Épica | 900 | Consum. | historia | 5 de daño al objetivo y cadena a 2 más con 2 |
| 13 | Corrosión ☣️ | Poder elemental | Rara | 400 | Consum. | historia | Pierde 1 vida cada 2 s hasta 4 (máx. 2 en jefe) |
| 14 | Reparación (botiquín) | Consumible | Común | 120 | Consum. | historia | +2 de casco (tope 5) |
| 15 | Radio | Consumible | Común | 200 | Consum. | historia | Ráfaga de 6 misiles (2 de daño c/u) |
| 16 | Escudo | Consumible | Rara | 250 | Consum. | historia | Absorbe los próximos 2 impactos al casco |
| 17 | Desvío de misil | Defensivo | Rara | 350 | Consum. (2 cargas) | **cpu y online («artefactos»)** | Un disparo a tu buque cae en agua vacía |

Fase 5 (candidatos, no incluidos): «Sonda» (revela si hay buque en una zona 2×2, solo salas «artefactos»), «Señuelo», estandartes del general, packs de temporada.

### «Desvío de misil»: semántica exacta
- **Cuándo se activa:** el rival dispara a una casilla **ocupada por un buque tuyo aún no impactado** y te quedan cargas (2 por partida). Un disparo a agua, o a una casilla de buque ya impactada, no gasta carga.
- **Qué pasa:** el servidor elige, con su generador aleatorio, una casilla **distinta, sin buque tuyo y que el tirador no haya disparado antes** (en una ráfaga, también excluye las de los disparos anteriores de esa ráfaga). Esa casilla se resuelve como **agua** y cuenta como un disparo fallado. La casilla apuntada **no se marca** como disparada (si se marcara, ese buque nunca podría hundirse y la partida no terminaría).
- **Si no hay casilla elegible** (imposible en la práctica): no se desvía y el disparo impacta normal.
- **Qué ve cada uno:** ambos reciben el mismo evento `shot_resolved` con `cell` = casilla donde cayó, `result: 'water'` y `deflected: true`. El tirador aprende **un solo bit**: que la casilla que apuntó estaba ocupada (lo mismo que sabría con un impacto, pero sin daño ni nombre del buque). Es un coste aceptado y por eso el artículo está **declarado a ambos al empezar** y limitado a 2 cargas. El defensor ve «Desvío usado, quedan N». La flota nunca se envía.
- **Ráfagas y contra computadora:** cada disparo de la ráfaga se evalúa por separado; una carga cubre un disparo. La IA enemiga trata el desvío como agua y puede volver a disparar a la casilla original. Vive en el motor puro compartido (`src/engine/artefactos/`), con el generador aleatorio inyectado (pruebas deterministas).
- **Online:** el artículo se declara en `ready`; en la sala debe haber regla «artefactos» (ver §5).
- **Versus local:** no disponible en la v1.

## 4. Economía

**Moneda:** «Anclas» ⚓ (inglés «Anchors»; decisión del dueño; el nombre y el símbolo son claves de traducción). Sin valor monetario, no transferible, no canjeable. Cada movimiento del libro lleva su `origen` (ganada, compra, regalo, reembolso, ajuste, gasto), lo que permite añadir las recargas y distinguir Anclas ganadas y compradas sin rehacer nada.

**Cómo se gana** (siempre acreditado por el servidor, una sola vez por hecho):

| Fuente | Cantidad | Límite |
|---|---|---|
| Conquistar un país por primera vez | 100 + 50 × nivel (150 / 200 / 250) | una vez por país |
| Nueva mejor marca de estrellas en un país | 30 por estrella nueva | una vez por estrella y país |
| Repetir una ruta completada | 20 + 10 × nivel + 10 × estrellas | máx. 150 ⚓/día por esta vía |
| Victoria online «clásica» (≥ 5 disparos totales) | 30 | máx. 10 partidas premiadas/día y 3 contra el mismo rival/día |
| Derrota online «clásica» (≥ 5 disparos totales) | 8 | dentro de los mismos topes |
| Partida online «artefactos» | 50 % de lo anterior | dentro de los mismos topes |
| Bonificación diaria (día UTC del servidor) | 25 / 25 / 30 / 30 / 40 / 40 / 75 (racha de 7, se reinicia si se falla un día) | 1 por día |
| Logros (Fase 5) | 20–100, una vez | catálogo fijo |
| Contra computadora y derrotas en historia | **0** | no se puede verificar / evita granjas |

**Tope global:** 400 ⚓/día por usuario en total (la bonificación no cuenta). **Sumideros:** compras, consumibles (se gastan en cada uso), futuras rotaciones de tienda.

**Ritmo objetivo** (jugador regular: ≈ 3 rutas de historia + 2 partidas online + bonificación ≈ 210 ⚓/día, ≈ 45 ⚓ por partida):

| Rareza | Precio típico | Partidas para comprarla |
|---|---|---|
| Común | 120–200 | 3–4 |
| Rara | 250–600 | 6–13 |
| Épica | 900–1 500 | 20–33 |
| Legendaria | 4 000 | ≈ 90 (3–4 semanas) |

Se revisa con métricas reales (§8) y los precios son datos del catálogo (se cambian sin desplegar código).

**Sin dinero real hasta la Fase 4 «Recargas».** Razones para no hacerlo ya: menores y consentimiento parental, consumo/reembolsos por país, pasarela, impuestos y facturación, y fraude de tarjetas y cuentas falsas (el Turnstile del registro sigue pendiente, hallazgo 5). **El diseño de las Fases 1–3 deja el camino listo** (libro inmutable con `origen`, saldo derivado, idempotencia por referencia externa, cifrado de campos): la Fase 4 solo añade tablas, un carrito y un webhook.

**Fase 4 · Recargas (carrito de Anclas)** — plan del dueño. Resumen (detalle en `design.md` §13):
- **Paquetes orientativos:** Marinero 500 ⚓ (US$ 1,99), Contramaestre 1 300 ⚓ (4,99), Capitán 3 000 ⚓ (9,99), Almirante 7 000 ⚓ (19,99); sin cajas aleatorias; precios por país con impuestos incluidos; los precios viven en una tabla del servidor.
- **Pasarela:** se programa contra un puerto `pasarela` para poder cambiar. **Recomendación:** **Mercado Pago** (Checkout Pro) si el público o el titular están en Latinoamérica: métodos locales (efectivo, transferencia, cuotas) y cobertura en AR, BR, MX, CL, CO, PE, UY; **Stripe Checkout** si el titular está en un país donde se pueda abrir (mejor API y pruebas); **PayPal** como complemento, con la comisión más alta y menos métodos locales. Verificar disponibilidad, comisiones e impuestos vigentes al decidir.
- **Verificación siempre en el servidor:** pago en página alojada por la pasarela (sin datos de tarjeta en nuestro dominio); el webhook valida la firma **y además consulta la API de la pasarela** (importe, moneda, estado, referencia); el cliente nunca avisa que pagó.
- **Idempotencia y atomicidad:** evento y pago únicos (índices ciegos); acreditación en una sola transacción SQL; reintentos seguros.
- **Estados del pedido:** pendiente, pagado, fallido, reembolsado, contracargo (y expirado a los 60 min).
- **Contracargo con Anclas ya gastadas:** se descuenta hasta el saldo disponible; el faltante queda como deuda que bloquea recargas y compras y se paga con las Anclas ganadas; los artículos ya comprados no se retiran, salvo abuso (≥ 2 contracargos: bloqueo y revisión).
- **Límites y antifraude:** 3 recargas/día, US$ 50/día, US$ 200/mes, primera recarga tras 24 h de antigüedad, reglas antifraude de la pasarela; las Anclas compradas no consumen el tope de ganancias ni cambian el ranking.
- **Legal:** términos de recarga con declaración de mayoría de edad o autorización parental (se guarda solo versión y fecha), política de privacidad, política de reembolsos (por defecto 14 días y solo Anclas no gastadas), aviso de que las Anclas no tienen valor monetario; revisión de un abogado del país del titular. Impuestos (IVA/VAT o equivalente) con ayuda de la pasarela y un contador.
- **Recibos:** la pasarela envía el suyo al correo que escribe el comprador (no guardamos correos); en la app, historial de recargas.
- **Conciliación diaria** (Vercel Cron una vez al día + `CRON_SECRET`): pagos de la pasarela vs pedidos vs libro.
- **Pruebas:** pasarela en modo de pruebas, webhooks simulados con firma, sin pagos reales en CI. **Secretos** solo en variables de entorno del servidor.

## 5. Juego limpio

1. **Cosméticos**: nunca alteran reglas, tiempos ni información. Lo que ve el rival (efecto de hundimiento) es solo un efecto visual cuando el buque ya está hundido.
2. **Historia** (un jugador): los artículos dan ventaja, pero no afectan a nadie más. Las estrellas y la puntuación **no se penalizan**; los récords de historia no se mezclan con el ranking.
3. **Online**: las salas tienen una regla fija al crearse: **«clásica»** (por defecto; sin artículos, cuenta para el ranking de amigos) o **«artefactos»** (se pueden llevar **como máximo 1 artículo de partida por jugador**, declarado en `ready` y **visible para ambos** antes del primer disparo; **no cuenta para el ranking**, pero sí para un historial aparte y para recompensas reducidas). El invitado ve la regla antes de unirse. El artículo se descuenta al declararlo y se devuelve si la sala termina sin empezar.
4. **Contra computadora**: se pueden probar los artículos que se poseen **sin consumirlos y sin recompensas** («práctica»), así no hay saldo que inflar.
5. Ningún artículo da información del tablero rival ni más disparos (Sonda y ráfagas extra quedan para la Fase 5 y solo en salas «artefactos»). Las Anclas compradas con dinero real (Fase 4) no cambian estas reglas: no hay artículos en partidas clásicas ni en el ranking.

## 6. Arquitectura (resumen)

- **Tablas** (`0011_artefactos.sql`, RLS: el cliente solo **lee** lo suyo): `item_catalog`, `wallets`, `wallet_ledger` (libro inmutable), `inventory`, `inventory_log`, `equipment`, `purchases`, `daily_claims`, `story_run_items`, `room_loadouts`.
- **Funciones SQL** `SECURITY DEFINER`, `search_path = ''`, solo `service_role`: `art_comprar`, `art_acreditar`, `art_equipar`, `art_consumir`, `art_devolver`, `art_bonificacion`, y versiones nuevas de `historia_registrar_fin`, `rooms_save` y `expire_rooms`.
- **API** única `api/artefactos/[accion].ts`: `catalogo`, `inventario`, `saldo`, `comprar`, `equipar`, `bonificacion`, `historial`.
- **Precios siempre del servidor**; compra idempotente por `idem_key`; saldo con `check (balance >= 0)` y fila bloqueada (`for update`); libro append-only con unicidad por hecho (una partida o sala no paga dos veces).
- **Historia**: el equipo se declara en `inicio` y se descuenta ahí; el cliente envía `usos` en `fin`; el servidor reejecuta con el motor (los usos deben corresponder al equipo, caber en los tiempos y respetar enfriamientos); lo no usado se devuelve.
- **Salas**: el artículo viaja en `ready`; el efecto se resuelve en `shoot` y se guarda en el mismo `rooms_save`; sin filtrar la flota; eventos Realtime `shot_resolved` ampliado.

## 7. Experiencia de usuario

Entrada: botón **🛍 Artefactos** en el menú online (`data-testid="online-menu-artifacts"`, junto a Amigos/Ranking) y chip con el saldo ⚓ en la cabecera. Móvil 390 px: una columna, tarjetas de 2 por fila, barra de filtros desplazable, botón de compra fijo abajo.

```
┌────────── Artefactos ───────────┐ 390 px
│ ⚓ 1 240        [Bonificación ✓]│
│ [Todo][Estilos][Poderes][Consum.]│  ← filtros (chips, rol tablist)
│ Modo: [Historia][Online][CPU]   │
│ ┌────────┐ ┌────────┐           │
│ │ ░ Arrec.│ │ 🔥 Munic│          │
│ │ RARA   │ │ RARA   │           │
│ │ ⚓ 600 │ │ ⚓ 400 │           │
│ │[Ver]   │ │[Comprar]│          │
│ └────────┘ └────────┘           │
│ ... Mi inventario · Mi equipo   │
└─────────────────────────────────┘
```
```
Detalle / vista previa 3D          Mi equipo (antes de zarpar)
┌───────────────────────┐          ┌──────────────────────────┐
│  [ canvas Fleet3D ]   │          │ Ruta: Japón · Élite       │
│  ◀ girar ▶  [Sin 3D]  │          │ Casco: Fantasma de plata  │
│ Camuflaje «Arrecife»  │          │ Consumibles (máx. 4):     │
│ Rara · permanente     │          │  Reparación  [-] 2 [+]    │
│ Solo estética.        │          │  Radio       [-] 1 [+]    │
│ [Comprar ⚓ 600]      │          │ Quedan: Rep 3 · Radio 1   │
│ Saldo tras: ⚓ 640    │          │ [Zarpar]   [Sin artículos]│
└───────────────────────┘          └──────────────────────────┘
```
- **Tienda**: filtros por categoría, modo, rareza y «los que puedo pagar»; orden por precio/rareza; tarjetas con rareza en texto e icono (no solo color).
- **Vista previa 3D**: reutiliza `Fleet3D.tsx` y la escena de historia; sin WebGL se muestra una muestra 2D (como la vista de respaldo de historia).
- **Compra**: confirmación con saldo resultante; un solo toque con botón deshabilitado durante la petición (la clave `idem_key` se genera por intento); mensajes en una región `aria-live="polite"`: «Compraste X. Te quedan N ⚓.» / «No te alcanza: faltan N ⚓.» / «Ya tienes el máximo (N).» / «Artículo no disponible.» / «Sin conexión; no se cobró nada» (si la respuesta se pierde, reintentar con la misma clave devuelve el resultado original).
- **Inventario / Equipar**: cosméticos por ranura (casco, estela, hundimiento) con desequipar; consumibles con cantidades.
- **«Mi equipo»**: paso nuevo antes de zarpar en historia y antes de `ready` en salas «artefactos»; siempre con «Sin artículos».
- **Estados**: vacío («Aún no tienes artefactos. Gana Anclas conquistando países.»), cargando (esqueletos), error de red con «Reintentar», sesión caducada («Inicia sesión de nuevo»), historia sin sesión (sin tienda; solo recogibles de la ruta).
- **Accesibilidad**: todo operable con teclado, foco visible, tarjetas como `button`/`article` con nombre completo, precio y rareza leídos por el lector, `prefers-reduced-motion` desactiva estelas y giros, contraste AA, objetivos táctiles ≥ 44 px.

## 8. Seguridad, privacidad, pruebas, métricas, riesgos

- **Seguridad** (mapa a `ANALISIS_SEGURIDAD.md`): misma postura que historia/salas: RLS solo lectura propia, `anon` sin acceso, escrituras por RPC `service_role`, borrado en cascada con la cuenta, sin PII en Sentry, CSP sin cambios (todo es del propio dominio; los modelos/efectos van empaquetados, sin CDN). Dependencia: cerrar el hallazgo 5 (Turnstile en registro) **antes de abrir la tienda al público**, porque las cuentas falsas son el vector de granja de Anclas.
- **Cifrado y trazabilidad (regla del dueño):** nada de identificadores, saldos ni transacciones en el código, los logs ni la telemetría. Lo nuevo (libro, pedidos, recargas, compras) guarda sus datos sensibles **cifrados por campo con AES-256-GCM** (nonce aleatorio único por cifrado) con una **clave por usuario derivada con HKDF-SHA-256** de una clave maestra `CIFRADO_MAESTRA` que vive solo en el servidor; el identificador del usuario y el propósito entran como contexto y como AAD, de modo que un registro copiado a otro usuario no descifra. Un **seudónimo HMAC** estable por usuario sustituye al id real en logs y métricas, y un **índice ciego** HMAC permite la idempotencia sin guardar referencias en claro. Hay versión de clave (`kv`) para rotar sin romper datos. Se usa el módulo `api/_lib/cifrado/` (`cifrar_para_usuario`, `descifrar_para_usuario`, `seudonimo_usuario`) que implementa la coordinación. **Todo es aditivo:** salas, chat, ranking, historia y sesión no se tocan ni se recifran. **Límites:** no protege frente a quien tenga a la vez la clave maestra y la base; los enteros de saldo quedan en claro dentro de la base para garantizar el control de doble gasto (ver pregunta 11); la clave maestra se genera por entorno, se guarda cifrada en Vercel, tiene copia offline y se rota con `kv`. Detalle en `design.md` §10.
- **Pruebas:** unitarias del motor de artículos y economía; PGlite (RLS, RPC, restricciones, idempotencia, libro); Playwright (tienda, compra, equipar, móvil 390 px, sala «artefactos» con dos navegadores); QA real con usuarios `qa_*` desechables (compras, doble gasto concurrente, precios manipulados, replays); informe de seguridad por BS-QA-seguridad-online.
- **Métricas sin datos personales:** contadores diarios agregados (sin `user_id`): compras por artículo, Anclas emitidos/gastados, saldo mediano, % de jugadores que compran, partidas «artefactos» vs «clásicas», activaciones de Desvío. Alertas: emitidos/gastados > 2 durante 7 días; un usuario sobre el tope diario; saldo ≠ suma del libro.
- **Riesgos:** inflación (topes diarios, sumideros de consumibles, precios ajustables); pay-to-win (sin dinero real hasta la Fase 4; después, las Anclas compradas no compran ventaja en el ranking; regla «artefactos» opt-in, 1 artículo, visible, fuera del ranking); granjas con bots/cuentas falsas (Turnstile, topes por usuario y por pareja, 0 por derrotas y por contra-computadora); pérdida o fuga de la clave maestra (QA ≠ producción, copia offline, falla cerrada); contracargos y fraude en la Fase 4 (verificación por consulta a la pasarela, límites, deuda); complejidad en `rooms_save` (la parte más delicada: ver `design.md` §6, con pruebas de reversión y rematch); coordinación con la rama de recompensas de ruta (constantes compartidas, ids idénticos).

## 9. Plan por fases

| Fase | Contenido | Esfuerzo | Criterio de salida |
|---|---|---|---|
| **0** | Recogibles en la ruta (`feature/historia-recompensas`, otro agente) | ya en curso | Radio y Reparación recogibles y probados; constantes exportadas del motor (`objetos_ruta`) |
| **1** MVP | Anclas + libro; tienda; cosméticos de barco; consumibles Reparación y Radio equipados en historia; bonificación diaria; recompensas de historia | **L** | Compra idempotente y sin doble gasto (prueba concurrente); RLS verificada; historia con equipo reejecutada por el servidor; E2E móvil; QA real sin hallazgos Alto/Medio |
| **2** | Poderes elementales + Escudo en historia | **M** | Cada poder determinista en el motor y validado por reejecución; balance revisado con simulaciones |
| **3** | Salas «artefactos», Desvío (online y contra computadora), recompensas online, historial aparte | **L** | Desvío sin fuga de flota (prueba), `rooms_save` atómico con reversión, ranking intacto con salas clásicas, dos navegadores en verde |
| **4** Recargas | Carrito de Anclas con dinero real: paquetes, checkout alojado, webhook firmado con consulta a la pasarela, libro atómico e idempotente, contracargos, recibos, conciliación diaria, términos legales | **L** | Pasarela en modo de pruebas con todos los escenarios en verde (duplicados, fuera de orden, importe alterado, contracargo); conciliación sin diferencias; documentos legales revisados por un abogado; decisión del dueño de pasar a producción |
| **5** | Rotación de tienda, eventos, logros, Sonda | **M** | Métricas de economía estables 4 semanas |

Orden y paralelismo: Fase 1 = migración y RPC (BS-dev-backend-online) → API y motor del equipo (backend) en paralelo con pantalla de tienda sobre `mock_artefactos_api.ts` (BS-dev-frontend-online, como se hizo con amigos y ranking); las pruebas PGlite y las de seguridad (BS-QA-seguridad-online) arrancan con la migración; E2E (BS-QA-e2e-online) con la UI simulada. Fase 2 y el diseño de la Fase 3 pueden solaparse; Fase 3 no empieza hasta cerrar la 1 porque modifica `rooms_save`. Detalle por tarea en `tasks.md`.

## 10. Preguntas abiertas para el dueño (recomendación por defecto)

1. **¿Los artículos de ventaja cuentan en el ranking?** → *No: solo las salas «clásicas» cuentan; las «artefactos» tienen historial aparte.*
2. **¿Regalo o trueque entre amigos?** → *No en la v1* (facilita el lavado de Anclas con cuentas falsas); reconsiderar con regalo de cosméticos de una sola vía en la Fase 5.
3. **¿Pagos con dinero real?** → *Decidido: sí, en la Fase 4 «Recargas», con revisión legal;* sin cajas aleatorias.
4. **¿Cuántos artículos por partida online?** → *1 por jugador, visible para ambos;* subir a 2 solo si los datos lo piden.
5. **¿Las salas nuevas son «clásicas» por defecto?** → *Sí; «artefactos» se elige al crear la sala o el reto a un amigo.*
6. **Contra la computadora: ¿práctica gratis con cualquier artículo poseído (sin consumir ni premios)?** → *Sí.*
7. **¿Qué pasa con los consumibles si abandonas una ruta?** → *Se devuelven los no usados;* solo se pierden los usados. (Alternativa más dura: perderlos todos.)
8. **País y moneda de cobro** (dónde está el titular y a quién se vende): → *El país del titular; moneda local con impuestos incluidos.*
9. **Pasarela preferida:** → *Mercado Pago si el público es latinoamericano; Stripe si el titular puede abrirla; PayPal solo como complemento.*
10. **¿Se distinguen las Anclas ganadas y las compradas** (saldo separado y orden de gasto)? → *Un solo saldo visible; el libro guarda el `origen` para poder separarlas después; el contracargo revierte primero lo comprado.*
11. **¿Se cifran también los enteros de saldo?** → *No: quedan en claro en la base para el control atómico de doble gasto; todo lo que identifica (referencias, importes en dinero real, datos de pago) va cifrado.*
