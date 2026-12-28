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

## Recargas (Fase 4)
Rutas `recarga_*` bajo `/api/artefactos/`, códigos de error nuevos, límites y decisiones de deuda en `docs/artefactos/RECARGAS.md`. Motivos nuevos del libro: `recarga`, `recarga_reembolso`, `recarga_contracargo`. Con `RECARGAS` apagado todas las rutas de cliente responden `503 recargas_no_disponibles`.
