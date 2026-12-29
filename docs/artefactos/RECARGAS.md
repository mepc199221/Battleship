# Recargas de Anclas: diseño y contrato (Fase 4)

Implementa `openspec/changes/artefactos-marketplace` Fase 4. Pasos de puesta en marcha: `RECARGAS_ACTIVACION.md`. Textos legales (borrador): `docs/legal/`.

## Rutas (todas bajo `/api/artefactos/`, integradas en la función existente `[accion].ts`: no se añadió ninguna función)
| Acción | Método | Quién | Descripción |
|---|---|---|---|
| `recarga_paquetes` | GET | sesión | Paquetes, métodos, límites, versión de términos y, si hay bolívares, tasa y precios VES. 503 `recargas_no_disponibles` si está apagado. |
| `recarga_crear` | POST | sesión | `{paquete_id, metodo, idem_key, terminos}`. El cliente nunca envía importes. Devuelve `ref`, `url` de la pasarela (USD) o datos de cobro y cotización (VES). Idempotente por `idem_key`. |
| `recarga_estado` | GET `?ref=` | sesión (dueño) | Estado; consulta a la pasarela y aplica el estado real (sincronización). |
| `recarga_ves_referencia` | POST | sesión | `{ref, referencia, fecha}` pasa a `por_verificar`. Referencia única global (índice ciego). |
| `recarga_recibos` | GET | sesión | Historial propio. |
| `recarga_webhook_stripe` / `_paypal` | POST | pasarela | Firma (Stripe HMAC con tolerancia de tiempo; PayPal verify-webhook), consulta a la pasarela y verificación de importe, moneda y estado. Responde 200 ante duplicados. |
| `recarga_ves_pendientes` / `_resolver` | GET/POST | dueño (`RECARGAS_ADMIN_SECRET`) | Comparación en tiempo constante; sin secreto configurado = 401. |
| `recarga_conciliar` | GET/POST | cron (`CRON_SECRET`) | Reconcilia pedidos pendientes y recientes con la pasarela, expira y alerta. |

Códigos nuevos: `recargas_no_disponibles` 503, `tasa_no_disponible` 503, `terms_required` 403, `account_too_new` 403, `deuda_pendiente` 403, `recargas_bloqueadas` 403, `pasarela_error` 502, `firma_invalida` 401, `cotizacion_vencida` 409, `referencia_duplicada` 409, `monto_insuficiente` 422, `estado_invalido` 409, `admin_no_autorizado` 401 (más los ya existentes `rate_limited`, `invalid_request`, `not_found`). Libro: origen `compra` para el abono y `reembolso` / `ajuste` (motivos `recarga_reembolso` / `recarga_contracargo`) para los reversos.

## Decisiones
- Paquetes fijos en servidor (tabla `recarga_paquetes`, USD en centavos, impuestos incluidos, sin cajas aleatorias): marinero US$ 0,99 = 500; contramaestre 2,49 = 1350 (+8 %); capitán 4,99 = 3000 (+20 %); almirante 9,99 = 6500 (+30 %).
- Acreditar solo por aviso firmado o sincronización contra la pasarela. El retorno del navegador nunca acredita. Cada aviso, sondeo o conciliación consulta el estado real y lo aplica (tolera duplicados y desorden).
- Idempotencia: referencia única del asiento en el libro + bloqueo del pedido + CAS del saldo; aviso deduplicado por índice ciego de `<pasarela>:<id de evento>`.
- Deuda: reembolso o contracargo descuentan las Anclas de la recarga; si ya se gastaron el saldo cifrado queda NEGATIVO (deuda). Mientras sea negativo: `insufficient_funds` al comprar y `deuda_pendiente` al recargar; lo ganado jugando lo cubre. No se retiran artículos. Dos contracargos = `recargas_bloqueadas`.
- Cifrado: el detalle del pedido (importes, referencias, cotización VES, referencia bancaria) va cifrado por usuario (`rec.pedido`); la base solo ve estado, fechas y índices ciegos. Sin sumas SQL de montos cifrados: la conciliación recorre pedidos.
- Bolívares: precio USD es la fuente; tasa en micro-Bs por USD; monto = techo(USD x tasa x (1 + margen)) a 2 decimales (BigInt). Cotización bloqueada en el pedido (15 min); la acreditación compara contra ella. Tasa: proveedor por variables o manual con fecha; caché; más vieja que `TASA_VES_MAX_EDAD_H` o ausente = `tasa_no_disponible`; se rechaza tasa <= 0 y saltos grandes sin confirmación manual. Referencia bancaria con índice ciego global único mientras el pedido esté vivo. Pedidos `por_verificar` vencen a las 72 h; un pago tras vencer la cotización entra como reclamo.
- Límites por usuario: pedidos/día, USD/día, USD/mes, antigüedad de cuenta; en VES más estrictos y tope de pedidos por verificar.
- Tablas (migración `0015_recargas.sql`, la 0014 la ocupó otra fase): `recarga_paquetes`, `recarga_pedidos`, `recarga_eventos`, `terminos_aceptados`, `recarga_tasa`, `recarga_alertas`, todas con RLS y sin acceso para `anon`/`authenticated` (solo `service_role` mediante funciones `rec_*`). Pruebas de lo que puede y no puede leer cada rol en `tests/online/recargas.spec.ts`.
- Webhooks y cuerpo crudo: la función desactiva `bodyParser` y reconstruye `req.body`.
- Google Pay: solo a través de lo que ofrece el Checkout alojado de Stripe; con PayPal no se integra su SDK.

## Cliente
`src/online/artefactos/RecargarTab.tsx` (pestaña «Recargar», visible solo si `recarga_paquetes` responde con paquetes), `recargas_api.ts`, `mock_recargas_api.ts` (simulado para pruebas y E2E). El retorno del checkout llega como `/?recarga=<ref opaca>`: abre el estado y limpia la URL.

## Pruebas
`tests/online/recargas.spec.ts` y `recargas_ves.spec.ts` (PGlite, pasarelas simuladas, concurrencia), `tests/unit/recargas_unidad.spec.ts` (firmas, adaptadores con `fetch` falso, tasa, conversión), `tests/e2e/recargas.spec.ts` (UI contra el simulado, 390 px).
