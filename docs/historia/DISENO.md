# Modo historia · «Conquista los mares»

Estado: diseño v1 (2026-12-27). Rama de integración: `main-online`. Nada de esto llega a `main` hasta que el usuario lo pida.

## Idea
Navegas un barco por la ruta marítima de un país. Aparecen obstáculos (barcos pequeños, rocas y misiles lanzados contra ti) que debes derribar **apuntando con el cursor y disparando, o con clic sobre el objeto**. Cada objeto tiene vida: se le quita poco a poco hasta derribarlo. Arriba hay un **timeline** con el progreso de la ruta. Al llegar al final con el casco sano **conquistas el país** (se marca en el mapa). Una ruta por país; la dificultad sale del nivel del país (1 Recluta, 2 Veterano, 3 Élite).

## Reglas
- **Vista:** 3D con three.js, cámara fija detrás del barco, el barco avanza solo a velocidad constante por la ruta; el jugador no conduce, **apunta y dispara**. (Navegación lateral entre 3 carriles: tecla ←/→ o A/D y botones táctiles; opcional, sin ella el modo ya es jugable.)
- **Disparo:** clic/toque sobre un objeto o mantener el cursor sobre él y pulsar Espacio. Cañón con recarga de 0,35 s. Daño base 1 punto por impacto. Los objetos muestran una barra de vida.
- **Casco:** 5 puntos de vida del barco. Un barco pequeño o una roca que llega al barco quita 1; un misil que llega quita 1 (los misiles se derriban con 1 impacto pero son rápidos y pequeños). Casco 0 = derrota (se puede reintentar).
- **Obstáculos** (vida base, se multiplica por el nivel del país: ×1, ×1,5, ×2, redondeado hacia arriba):
  | Tipo | Vida | Velocidad de acercamiento | Puntos |
  |---|---|---|---|
  | Roca | 4 | lenta | 10 |
  | Barco pequeño | 3 | media (se mueve lateral) | 20 |
  | Misil | 1 | rápida | 15 |
  | Jefe de ruta (final) | 20 | media | 150 |
- **Ruta:** longitud 60 s (nivel 1), 75 s (nivel 2), 90 s (nivel 3) de navegación. Se genera de una **semilla** determinista (`rng.ts` existente) con oleadas crecientes; el último tramo es el jefe. El timeline marca oleadas y el jefe.
- **Puntuación:** suma de puntos por objeto derribado + bonus de casco (100 por punto restante) + bonus de precisión (hasta 200) − 0 si no se completa. **Estrellas:** 1 = completar, 2 = casco ≥ 3, 3 = casco 5 y precisión ≥ 70 %.
- **Progreso:** países conquistados, mejor puntuación, mejor tiempo y estrellas por país. Los países se desbloquean libres (sin orden obligatorio), pero el mapa muestra el nivel.
- **Offline:** sin sesión online se puede jugar la ruta pero no se guarda; con sesión, se guarda en la cuenta.

## Arquitectura
- Motor puro y determinista en `src/engine/historia/` (sin three.js ni DOM): `rutas.ts` (generador por semilla), `simulacion.ts` (paso de simulación con `dt` fijo, entradas = lista de disparos `{t, x, y}` y carril), `puntuacion.ts`. Probado con pruebas unitarias.
- Escena 3D en `src/components/historia/` (reutiliza el estilo/modelos de `Fleet3D.tsx`), HUD con timeline, casco, puntos; selector de país desde `WorldMap`/menú de modos (`ModeMenu`).
- Servidor: Supabase + una función `api/historia/[accion].ts` (acciones `inicio`, `fin`, `progreso`). Las tablas no se escriben desde el cliente.

## Datos (migración `0010_historia.sql`)
- `story_runs(id uuid pk, user_id → auth.users on delete cascade, country text, level smallint, seed bigint, started_at timestamptz, finished_at timestamptz null, status text check in ('en_curso','completada','derrota','invalida'), score int, hull smallint, shots int, hits int, stars smallint)`.
- `story_progress(user_id, country text, conquered_at, best_score, best_time_ms, stars, runs int, primary key(user_id,country))`.
- RLS activado: el usuario solo **lee** lo suyo (`auth.uid()`); `insert/update/delete` solo por `service_role`. Borrado de cuenta en cascada (privacidad). Índices por `(user_id)` y ranking opcional por país.

### Implementación del servidor (v1)
- `story_runs` añade `duration_ms`; índice único parcial: una sola partida `en_curso` por usuario. `story_progress` solo guarda países conquistados (`runs` = veces completado).
- `historia_registrar_fin()` (SECURITY DEFINER, `search_path` vacío, solo `service_role`) cierra la partida y acumula mejores marcas en una transacción; devuelve `null` si ya estaba cerrada.
- Código: `api/historia/[accion].ts` (una función), lógica en `api/_lib/historia/` (`validar.ts`, `servicio.ts`, `almacen_supabase.ts`, `motor.ts` adaptador de `src/engine/historia`). País = `name_en` exacto de `country_catalog`. Semilla con `crypto.randomInt` (1..2^31-2).
- Errores nuevos: `404 not_found` (partida ajena o inexistente, indistinguibles), `409 run_closed`, `409 run_in_progress` (dos `inicio` simultáneos del mismo usuario chocan con el índice único `story_runs_en_curso_uidx`: se cierra la anterior y se reintenta una vez; si vuelve a chocar, 409), `422 invalid_run` (trampa o partida abierta más de ruta + 15 min: la partida pasa a `invalida`; no se puede reintentar `fin`), `429 rate_limited` con `retry_after_s`, `400 invalid_request` (forma del cuerpo, no toca la partida).
- Cadencia: máximo 16 disparos en cualquier ventana de 5 s (3,2/s sostenidos). Cuerpo ≤ 64 KB, ≤ 600 eventos por lista, tiempos estrictamente crecientes en [0, ruta + 25 s] (la prórroga del jefe del motor; con 5 s el ≈ 8 % de las victorias en nivel 3 daban 422), `x`,`y` en [-1,1].
- Límite de inicios: 30/hora por usuario contando filas de `story_runs` (sin tabla extra).
- `fin` sin completar ni derrota (ruta abandonada) se cierra como `invalida` con 200.

## Contrato de API (todas autenticadas con el token del usuario)
- `POST /api/historia/inicio` `{country}` → `{run_id, seed, level, started_at}`. El **servidor elige la semilla** y el nivel (el cliente no puede escoger una ruta fácil). Límite: 1 partida en curso por usuario (la anterior pasa a `invalida`) y 30 inicios/hora.
- `POST /api/historia/fin` `{run_id, eventos: [{t, x, y}...], carril: [{t, c}...]}` → `{status, score, stars, conquistado, progreso}`. **El servidor reejecuta la simulación determinista** con la semilla y los eventos y calcula el resultado; ignora puntuación enviada por el cliente. Rechaza: partida ajena o ya cerrada, duración real (`now - started_at`) menor que el 80 % del tiempo simulado de la partida (una derrota rápida es válida; una victoria dura lo que su simulación) o mayor que ruta + 15 min, más de 3,2 disparos/s sostenidos, listas de más de 600 eventos, tiempos no crecientes.
- `GET /api/historia/progreso` → `{paises: [{country, conquered_at, best_score, best_time_ms, stars}]}`.
- Errores con el mismo formato que el resto de la API (`api/_lib/errores.ts`); sin datos internos en los mensajes.

## Campaña por países (8.1–8.3)

- **Orden:** países atacables (`attackable_countries`, sin Antártida) por nivel ascendente y luego por `name_es` (`localeCompare('es')`). Módulo puro compartido: `src/engine/historia/campana.ts`.
- **Desbloqueo:** al empezar hay 3 abiertos (los 3 primeros); cada país conquistado abre 2 más. Desbloqueados = los primeros (3 + 2 × conquistados) del orden ∪ los ya conquistados. Un conquistado siempre se puede repetir para mejorar récord.
- **Puntos:** totales = suma de `best_score` de los países conquistados; estrellas totales = suma de `stars`. Se calculan siempre en el servidor desde `story_progress` (sin migración).
- **API:** `inicio` de un país bloqueado (o no atacable) → `403 country_locked` («Ese país aún está bloqueado.», sin revelar el orden). `progreso` añade `desbloqueados`, `siguientes` (los 2 que abrirá la próxima conquista), `puntos_totales`, `estrellas_totales`, `conquistados_total`. `fin` añade `puntos_totales` y `desbloqueados_nuevos` (vacío si no hay conquista nueva). Los campos anteriores no cambian.

## Ranking global (9.1, migración `0011_ranking_historia.sql`)

- **Dos rankings distintos:** «Entre amigos» (`GET /api/ranking`, victorias online entre amigos aceptados) y el **ranking global del juego**, que es el del modo historia: puntos totales de campaña de todos los jugadores registrados.
- `GET /api/historia/ranking` (sesión obligatoria; 401 sin token; misma función `api/historia/[accion].ts`) → `{ entries: [{ rank, nickname, puntos_totales, estrellas_totales, conquistados, is_me }], me: { rank, puntos_totales, estrellas_totales, conquistados } | null, total_jugadores }`.
- **Cálculo:** una sola consulta agregada (`historia_ranking(p_user, p_limit)`, SECURITY DEFINER, solo `service_role`) sobre `story_progress` + `profiles`: puntos = suma de `best_score` de los países conquistados, estrellas = suma de `stars`. Las derrotas y rutas sin conquistar no escriben en `story_progress`, así que no suman. Solo aparecen jugadores con >= 1 conquista.
- **Orden:** puntos desc; `conquistados` desc; quien conquistó antes (menor `conquered_at` más reciente); nickname. `rank` es la posición (1..n). Top 20; `me` trae mi posición aunque esté fuera; `null` sin conquistas. `total_jugadores` = jugadores con conquistas.
- **Privacidad:** solo nickname público y agregados; nunca `user_id` ni correo (`is_me` basta para resaltar la propia fila; el servicio aplica además una lista blanca de campos). Sin caché (`no-store`). Sin límite por usuario propio: la consulta está acotada (agregado + 20 filas) y la función de Vercel ya tiene el límite general.
## Recompensas: Reparación y Radio (10.x)

Petición: «mientras más difícil el nivel, puede tener vidas en el camino u objetos que le ayuden a eliminar obstáculos, como ráfaga de misiles a los objetivos, y es un radio el elemento.»

- **Cajas** (recogibles): viajan por los carriles como los obstáculos pero **no se pueden disparar**. Dos tipos: **Reparación** (❤, +1 de casco, tope 5) y **Radio** (📻, se guarda en la bodega, tope 2). Cantidad por nivel: 1 = ninguna; 2 = 1 Reparación + 1 Radio; 3 = 2 + 2.
- **Generación** (`generar_cajas` en `rutas.ts`): determinista desde la semilla con un generador aleatorio **independiente** del de los obstáculos (otra mezcla de la semilla), así el calendario de obstáculos no cambia (huella SHA-1 de rutas antiguas verificada en pruebas). Aparición en [6 s, duración − 25 s − 10 s de viaje]: ninguna aparece en los 6 primeros s y ninguna **llega** al barco en los últimos 25 s (el jefe sale a los 20 s). Separación mínima de 12 s (aparición y llegada, misma velocidad). Carril y orden de tipos los decide la semilla. Velocidad fija 0,1/s (10 s de viaje, sin el multiplicador de nivel de los obstáculos).
- **Recogida:** al llegar a la línea del barco (z ≤ 0) se recoge si el carril del barco (`carril_actual`, el de los eventos `carriles {t,c}`) es el de la caja; si no, se pierde. La caja se cuenta en `recogidos` aunque el tope impida aprovecharla (Reparación con casco 5, Radio con bodega llena).
- **Uso del Radio:** evento de entrada `usos: [{t}]`. Ráfaga de **4 misiles de 2 de daño**. Objetivos: obstáculos en pantalla **salvo el jefe** (el jefe sigue siendo habilidad del jugador), ordenados del más próximo (menor `z`, luego menor `id`). Con m = min(4, n) objetivos, el misil i va al objetivo i mod m: 1 obstáculo recibe 8; 2 reciben 4 y 4; 3 reciben 4, 2, 2; 4 o más, 2 a cada uno de los 4 más próximos. El daño se suma por objetivo (el sobrante se pierde). Los derribos dan los puntos normales del obstáculo pero **no cuentan como disparos ni aciertos** (la precisión no se infla). Enfriamiento de 1,5 s entre usos. Sin Radio, en enfriamiento o con la ruta terminada no hace nada. Con el campo vacío el Radio se gasta sin efecto. En la misma marca de tiempo el orden es carril, uso, disparo.
- **Balance (nivel 3):** con recompensas el bot ganaba el 100 % (> 95 %), así que el nivel 3 sube un **+5 % extra de vida** (`vida_extra_nivel3 = 1.05`) a roca, barco y jefe: tras redondear hacia arriba, roca 8 → 9, barco 6 → 7, jefe 40 → 42 (el misil se queda en 2). Medido con 200 semillas y el bot (mismos criterios que antes, estrellas 0/1/2/3):
  | Caso | Nivel 1 | Nivel 2 | Nivel 3 |
  |---|---|---|---|
  | Antes (sin cajas) | 100 % · 0/0/0/200 | 100 % · 0/0/0/200 | 98 % · 4/17/55/124 |
  | Con cajas, sin ajustar | 100 % | 100 % | 100 % · 0/1/22/177 |
  | **Final (cajas + 5 % de vida)** | 100 % · 0/0/0/200 | 100 % · 0/0/0/200 | **97,5 % · 5/19/57/119** |
  En el nivel 3 el bot recoge 2 + 2 cajas y usa ~1,95 Radios por partida; en el nivel 2, ~0,6.
- **Puntos y estrellas:** solo los calcula el servidor, sin cambios en la fórmula (los derribos por Radio suman puntos de objeto; una Reparación puede devolver el casco 5 para la 3.ª estrella).

### Contrato para el cliente

- **Estado/instantáneas del motor:** `sim.cajas: {id, tipo: 'reparacion'|'radio', carril, z, x}[]` (visibles, `z` 1 = horizonte, 0 = el barco), `proyectar_caja(c)` → `{x, y, rx, ry}` (misma proyección que los obstáculos), `sim.bodega` (0..2), `sim.puede_radio`, `sim.recogidos {reparacion, radio}`, `sim.radios_usados`, `sim.usar_radio()` (devuelve si se aceptó; registra en `sim.registro_usos`), `sim.registro_usos: {t}[]`.
- **Eventos del paso** (`sim.eventos`): `recogida {id, caja, x, y}`, `caja_perdida {id, caja}`, `radio {impactos: [{id, x, y}]}` (un impacto por misil; vacío si no había objetivos), más los `derribo` de siempre.
- **`simular_ruta`:** entrada `usos?: {t}[]` (opcional); resultado añade `recogidos {reparacion, radio}` y `radios_usados`. Los campos anteriores no cambian.
- **API:** `POST /api/historia/fin` acepta `usos?: [{t}]` junto a `eventos` y `carril`. Forma inválida (no es array, elementos sin `t` finito, más de 2) → 400 sin tocar la partida; tiempos no crecientes o fuera de [0, ruta + 25 s] → 422 `invalid_run`; un uso que la simulación no acepta (sin bodega o en enfriamiento) → 422 e `invalida`. Sin `usos`, el cliente anterior funciona igual. El cliente no envía ni puede afirmar recogidas: salen de la simulación del servidor. No hay migración.
- **Bot / `window.__historia__.autojugar`:** `bot_jugar` ya cambia de carril para recoger la caja más cercana (cuando le faltan < 1,5 s) y usa el Radio con ≥ 3 obstáculos visibles; la interfaz solo debe llamar a `bot_jugar` como hasta ahora y enviar `sim.registro_usos`.

### Cliente de recompensas y pantalla completa (10.7, 11.1)

- **Cajas:** cubo con símbolo en 3D y cuadrado con símbolo en 2D (Reparación = corazón con cruz, verde; Radio = aparato con antena, ámbar). No se disparan. Aviso `aria-live` al recoger o perder una caja.
- **Radio:** HUD `historia-bodega` (2 casillas, `data-radios`), botón `historia-radio` (`data-listo`, `data-enfriando`, barra de enfriamiento de 1,5 s, `aria-label` con el estado), tecla **R**, voz «radio / ráfaga». La ráfaga dibuja 4 misiles cian escalonados 0,08 s desde el cañón (`ultima_rafaga` como gancho de pruebas). `fin` envía `usos` solo si hubo alguno.
- **Pantalla completa:** `HistoriaApp` es el contenedor persistente que se pasa a pantalla completa (API real o respaldo CSS); `HistoriaJuego` recibe `pc` y adapta el layout (`data-completa`). En teléfono horizontal (<= 520 px de alto) HUD en una franja y controles superpuestos en los bordes. Sin probar en dispositivo real ni en iOS (ver informe).

## Seguridad
- Anti-trampas: resultado calculado en servidor por reejecución; límites de cadencia y de duración; semilla secreta hasta `inicio` (solo se conoce al empezar, no se puede precomputar).
- RLS verificado con pruebas: un usuario no lee ni escribe lo de otro; `anon` no accede; el cliente no puede insertar `story_progress`.
- Límite de ritmo y tamaño de cuerpo; sin PII en registros/Sentry.
- Honestidad: la reejecución impide inventar puntos, pero un bot que dispare con precisión sigue siendo posible; es el mismo nivel de riesgo de cualquier juego de un solo jugador y no afecta a otros jugadores. Los récords de historia no se mezclan con el ranking de batallas.

## Pruebas
- Unitarias: generador de rutas determinista, simulación (daño, vida, misiles, casco, jefe), puntuación y estrellas, validación del servidor.
- E2E (Playwright, un navegador): arrancar una ruta, ver timeline, disparar a un objeto y ver su barra bajar, completar una ruta acelerada por un parámetro de prueba, ver el país conquistado en el mapa; móvil 390 px sin desborde; sin errores de consola ni violaciones de CSP.
- QA real (`scripts/qa_real/`): inicio→fin contra Supabase real con la reejecución, intentos de trampa (puntuación inflada, eventos imposibles, partida ajena, doble cierre) y verificación de RLS. Máximo 10 partidas reales de la batalla clásica; la historia usa usuarios `qa_*` y se limpian.

## Fuera de alcance de la v1
Modo cooperativo/online entre jugadores, tienda de mejoras, ranking global de historia, música propia del modo (se reutiliza `MusicPlayer`), narrativa con voz.
