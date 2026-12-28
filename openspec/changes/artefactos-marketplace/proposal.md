## Why

El juego ya tiene tres modos (contra computadora, online entre amigos e historia) pero ningún sistema de progreso entre partidas: ganar no deja nada más que el récord. Una pestaña **Artefactos** (marketplace con moneda virtual ganada jugando) da una meta persistente, permite personalizar la flota y añade ayudas opcionales (poderes, botiquín, desvío de misiles) sin tocar la autoridad del servidor. Resumen ejecutivo: `docs/artefactos/PROPUESTA.md`.

## What Changes

- Moneda virtual **Anclas** (⚓, «Anchors» en inglés; nombre y símbolo como claves de traducción) con libro inmutable de movimientos con `origen` (ganada, compra, regalo, reembolso, ajuste, gasto), saldo derivado, idempotencia por referencia externa, bonificación diaria y recompensas por historia y partidas online (con topes diarios).
- **Cifrado de campos sensibles** de lo nuevo (AES-256-GCM, clave por usuario derivada con HKDF de `CIFRADO_MAESTRA`, AAD ligado al usuario, seudónimo HMAC para trazabilidad, índice ciego para idempotencia, versionado `kv`) usando el módulo `api/_lib/cifrado/` de la coordinación; todo aditivo.
- **Fase 4 «Recargas»:** carrito para comprar Anclas con dinero real, con verificación en el servidor por webhook firmado y consulta a la pasarela, libro atómico, contracargos, recibos y conciliación diaria (diseño en `design.md` §13).
- Catálogo de 17 artículos (cosméticos, poderes elementales, consumibles, defensivos) con precio, rareza y modos; los precios y reglas viven en la base de datos.
- Tienda, inventario, equipado y «Mi equipo» en el cliente, accesibles tras iniciar sesión (menú online y portada).
- Una función nueva `api/artefactos/[accion].ts` (`catalogo`, `inventario`, `saldo`, `comprar`, `equipar`, `bonificacion`, `historial`): 9 de 12 funciones del plan Hobby.
- Migración aditiva `0011_artefactos.sql`: tablas con RLS de solo lectura propia y funciones `SECURITY DEFINER` (`art_*`); nuevas versiones de `historia_registrar_fin`, `rooms_save` y `expire_rooms`.
- **Historia:** `inicio` acepta el `equipo` (consumibles que se llevan equipados); `fin` acepta `usos`; el servidor reejecuta el motor con ellos. Encaja con la **Fase 0** (`feature/historia-recompensas`, otro agente: recogibles en la ruta): **Radio** y **Reparación** son los mismos objetos del motor, ahora también comprables.
- **Salas online:** regla de sala `clasica` (por defecto, cuenta para el ranking) o `artefactos` (1 artículo por jugador, visible para ambos, fuera del ranking). Primer artículo de partida: **Desvío de misil**.
- **Contra computadora:** modo práctica con los artículos poseídos, sin consumirlos ni dar recompensas.

## Capabilities

### New Capabilities
- `artifact-catalog`: catálogo, precios del servidor, rareza, modos y disponibilidad.
- `artifact-wallet`: Anclas, libro con `origen`, fuentes, sumideros, topes y bonificación diaria.
- `artifact-crypto`: cifrado de campos, seudónimo de trazabilidad, índices ciegos, rotación y reglas de no exposición.
- `artifact-recharge` (Fase 4): paquetes, pedidos, webhook verificado, acreditación atómica, reembolsos y contracargos, conciliación, límites y términos.
- `artifact-inventory`: compra atómica e idempotente, inventario y equipado.
- `artifact-story-items`: consumibles y poderes en el modo historia (declarados en `inicio`, validados por reejecución).
- `artifact-match-items`: reglas de sala, artículos de partida, Desvío de misil y modo práctica contra computadora.
- `artifact-ui`: pestaña Artefactos, vista previa 3D, «Mi equipo», estados y accesibilidad.

### Modified Capabilities
- `story-progress` (cambio `modo-historia`): `inicio` y `fin` ganan campos opcionales (`equipo`, `usos`) y la respuesta de `fin` añade `anclas`; los campos anteriores no cambian.
- Salas online (`docs/online/CONTRATOS.md`): `rooms.rules`, `ready` con `item`, `shot_resolved.deflected`, `match_results.rules`; el ranking solo cuenta `rules = 'clasica'`.

## Fuera de alcance

- Dinero real **hasta la Fase 4**: las Fases 1–3 no cobran nada. Las recargas, la pasarela y la facturación se especifican aquí pero se construyen en la Fase 4, con revisión legal. Cajas aleatorias (loot boxes): nunca.
- Cifrar o migrar lo existente (salas, chat, ranking, historia, sesión, perfiles): fuera de alcance; el cifrado es solo para datos nuevos.
- Intercambio, regalo o subasta entre jugadores.
- Artículos en el versus local de 2–4 jugadores.
- Artículos de ventaja en partidas «clásicas» o en el ranking.
- Artículos que revelen el tablero rival o den disparos extra (Sonda: Fase 5, solo salas «artefactos»).
- Ranking global de historia o de riqueza; cosméticos creados por usuarios.
- Anti-bots avanzado: se mitiga con topes y Turnstile, no se elimina.

## Impacto

- **Seguridad y privacidad:** el cliente solo lee lo suyo (RLS); toda escritura por RPC `service_role` con `search_path = ''`; precios siempre del catálogo del servidor; compras idempotentes y atómicas (saldo bloqueado, `check balance >= 0`, libro append-only); recompensas únicas por hecho (restricción única en el libro); el efecto de un artículo online se resuelve en el servidor dentro del mismo `rooms_save` y nunca expone la flota (Desvío revela un solo bit, documentado y aceptado); sin PII ni identificadores en métricas, registros ni Sentry (se usa el seudónimo); datos sensibles del libro, pedidos y recargas cifrados por campo; datos en cascada con la cuenta; **dependencia:** cerrar el hallazgo 5 de `docs/seguridad/ANALISIS_SEGURIDAD.md` (Turnstile) antes de abrir la tienda al público.
- **Contratos:** actualizar `docs/online/CONTRATOS.md` (tablas, API, errores nuevos) y `docs/historia/DISENO.md` (campos de `inicio`/`fin`) al implementar.
- **Código compartido:** nuevo `src/engine/artefactos/` (puro, importaciones con `.js`, usado por cliente y servidor).
- **Coordinación:** constantes de Radio/Reparación importadas del motor de historia de la Fase 0; no se duplican.
- **Variables de entorno nuevas (solo servidor):** `CIFRADO_MAESTRA` (Fase 1); `PASARELA_SECRET`, `PASARELA_WEBHOOK_SECRET` y `CRON_SECRET` (Fase 4). Nunca en el repositorio.
- **Despliegue:** migración aditiva en la base compartida QA/producción; `vercel.json` sin rewrites obligatorios (se puede añadir `/api/artefactos` → `/api/artefactos/catalogo`); `tests/unit/api_rutas_vercel.spec.ts` debe contar 9 funciones.
