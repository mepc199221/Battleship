# Activar las recargas de Anclas (pasos para el dueño)

Las recargas vienen APAGADAS. Con `RECARGAS` sin definir (o distinta de `on`) la API responde `503 recargas_no_disponibles` y la aplicación oculta la pestaña «Recargar». Nunca pegues claves en el repositorio ni en un chat: se cargan solo en Vercel (Project > Settings > Environment Variables) y por entorno (Preview/QA y Production).

Estado de validación: el código se probó con pasarelas SIMULADAS y firmas generadas en las pruebas. No se probó contra Stripe ni PayPal reales: haz primero todo el recorrido en modo de pruebas (puntos 1 a 4).

## 1. Cuentas y claves
- Stripe: crea la cuenta, activa el modo de pruebas y copia la clave secreta de pruebas a `STRIPE_SECRET_KEY`. Habilita tarjetas y Google Pay en el Checkout alojado (Settings > Payment methods).
- PayPal: crea una app REST en developer.paypal.com (Sandbox primero). Variables: `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_ENV=sandbox` (en producción `live`).
- Los precios son USD con impuestos incluidos. Confirma con tu contador el tratamiento fiscal antes de cobrar (ver `docs/legal`).

## 2. Webhooks (la acreditación SOLO ocurre por aquí o por la conciliación)
Sustituye `<dominio>` por el dominio de la app.
- Stripe (Developers > Webhooks): URL `https://<dominio>/api/artefactos/recarga_webhook_stripe`. Eventos: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.refunded`, `charge.dispute.created`, `charge.dispute.closed`, `charge.dispute.funds_withdrawn`, `charge.dispute.funds_reinstated`. Copia el «Signing secret» a `STRIPE_WEBHOOK_SECRET`.
- PayPal (app > Webhooks): URL `https://<dominio>/api/artefactos/recarga_webhook_paypal`. Eventos: `CHECKOUT.ORDER.APPROVED`, `PAYMENT.CAPTURE.COMPLETED`, `PAYMENT.CAPTURE.DENIED`, `PAYMENT.CAPTURE.PENDING`, `PAYMENT.CAPTURE.REFUNDED`, `PAYMENT.CAPTURE.REVERSED`, `CUSTOMER.DISPUTE.CREATED`, `CUSTOMER.DISPUTE.RESOLVED`. Copia el id del webhook a `PAYPAL_WEBHOOK_ID`.

## 3. Variables de entorno (nombres exactos)
Obligatorias para cobrar: `RECARGAS=on`, `RECARGAS_URL_BASE` (https://<dominio>, sin barra final), y por pasarela `STRIPE_ENABLED=on` + `STRIPE_SECRET_KEY` + `STRIPE_WEBHOOK_SECRET`, `PAYPAL_ENABLED=on` + `PAYPAL_CLIENT_ID` + `PAYPAL_CLIENT_SECRET` + `PAYPAL_WEBHOOK_ID` + `PAYPAL_ENV`. Una pasarela con el interruptor en `on` pero sin claves se considera apagada (no se ofrece). También `CRON_SECRET` (cadena aleatoria larga; Vercel la manda como `Authorization: Bearer` al cron diario de `vercel.json`) y `CIFRADO_MAESTRA` (ya existente).
Opcionales (defectos entre paréntesis): `RECARGAS_ANTIGUEDAD_H` (24), `RECARGAS_LIMITE_DIA` (3), `RECARGAS_LIMITE_DIA_USD` (50), `RECARGAS_LIMITE_MES_USD` (200).
Aplica la migración `supabase/migrations/0015_recargas.sql` en QA y luego en producción (no se aplicó desde este desarrollo).

## 4. Pruebas en modo de pruebas (antes de producción)
Con claves de prueba: un pago aprobado (se acredita una vez), uno rechazado, un pedido abandonado (vence a los 60 min), doble clic, reenviar un webhook desde el panel de la pasarela (no duplica), un reembolso y una disputa simulada (descuenta las Anclas), y apagar el webhook un rato para ver que la conciliación diaria acredita el pago perdido. Comprueba que el cron responde 401 sin `CRON_SECRET`. Revisa los registros: no deben aparecer ids de usuario, importes ni claves.
Importante en Vercel: los webhooks necesitan el cuerpo CRUDO. `api/artefactos/[accion].ts` desactiva el `bodyParser` (`export const config`) y reconstruye `req.body` para las demás acciones; esto no se pudo verificar fuera de Vercel: prueba el webhook real de pruebas y confirma que la firma valida, y que el resto de acciones de artefactos siguen funcionando en el despliegue de QA.

## 5. Bolívares (VES), opcional: `RECARGAS_VES=on`
- Datos del comercio (solo en variables): pago móvil `VES_PAGO_MOVIL_BANCO`, `VES_PAGO_MOVIL_TELEFONO`, `VES_PAGO_MOVIL_DOCUMENTO`; transferencia `VES_TRANSFERENCIA_BANCO`, `VES_TRANSFERENCIA_CUENTA`, `VES_TRANSFERENCIA_DOCUMENTO`, `VES_TRANSFERENCIA_TITULAR`. Un método sin sus datos no se ofrece.
- Tasa de cambio: no hay URL ni valores en el código. Opción A, proveedor propio: `TASA_VES_URL` (responde JSON) y `TASA_VES_CAMPO` (ruta del campo con la tasa Bs por US$, p. ej. `data.rate`). Opción B, manual: `TASA_VES_MANUAL` (p. ej. `40.50`) con `TASA_VES_MANUAL_AT` (fecha ISO de cuando la fijaste; sin ella la tasa manual no vale). `TASA_VES_MODO=manual` fuerza la manual. Si la tasa es más vieja que `TASA_VES_MAX_EDAD_H` (24 h) o falta, el pago en bolívares se apaga solo (`tasa_no_disponible`) y la UI lo oculta. Ajustes: `TASA_VES_TTL_MIN` (30, caché), `TASA_VES_MARGEN_PCT` (0), `TASA_VES_SALTO_MAX_PCT` (25: un salto mayor respecto a la última tasa se rechaza hasta confirmarlo con tasa manual).
- Cotización: `VES_COTIZACION_MIN` (15 min). Monto en VES = USD x tasa x (1 + margen), redondeado hacia ARRIBA a 2 decimales y guardado cifrado en el pedido.
- Verificación: `VES_VERIFICACION_H` (72), `VES_RECLAMO_H` (48: un pago hecho tras vencer la cotización se acepta como reclamo en ese plazo), `VES_TOLERANCIA_PCT` (0), límites `VES_LIMITE_DIA` (2), `VES_LIMITE_DIA_USD` (20), `VES_POR_VERIFICAR_MAX` (2).
- `RECARGAS_ADMIN_SECRET`: cadena aleatoria larga, solo tuya.

### Cómo confirmar pedidos en bolívares
Revisa tu banco y, con el secreto en una variable de tu terminal (no en el historial compartido):
- Listar: `GET https://<dominio>/api/artefactos/recarga_ves_pendientes` con cabecera `Authorization: Bearer $RECARGAS_ADMIN_SECRET`. Devuelve código de pedido, referencia, fecha, monto cotizado y si es reclamo (sin identificar al usuario).
- Resolver: `POST https://<dominio>/api/artefactos/recarga_ves_resolver` con la misma cabecera y cuerpo `{"ref":"<ref del pedido>","decision":"confirmar","monto_ves":"1234.50"}` (monto realmente recibido, en bolívares con hasta 2 decimales) o `{"ref":"…","decision":"rechazar"}`. Se acredita solo si lo recibido es mayor o igual a lo cotizado (menos la tolerancia). Confirmar dos veces o en paralelo acredita una sola vez. Sin secreto o con uno incorrecto: 401.
Hay una interfaz `verificador_bancario` (`api/_lib/recargas/tipos.ts`) para conectar en el futuro una consulta automática al banco; no se inventó ninguna integración.

## 6. Lista de comprobación antes de cobrar de verdad
- [ ] Documentos de `docs/legal` revisados por un abogado y por un contador (IVA/VAT, menores, desistimiento por país; para bolívares: control cambiario, facturación y registro del comercio en Venezuela). Sube `version_terminos` en `api/_lib/recargas/config.ts` si cambia el texto.
- [ ] Migración 0015 aplicada; claves de producción cargadas solo en Vercel; webhooks creados con la URL de producción.
- [ ] Recorrido de pruebas del punto 4 completo y sin diferencias tras la conciliación.
- [ ] `PAYPAL_ENV=live` y claves live solo al final; `RECARGAS=on` al final de todo.
- [ ] Alguien revisa a diario las alertas de conciliación (tabla `recarga_alertas`: pagos sin pedido, importes distintos) y los pedidos por verificar.
- [ ] Reembolsos y contracargos: se hacen en la pasarela; el sistema descuenta las Anclas solo. Si el saldo queda negativo se bloquean compras y recargas hasta que se cubra jugando. Una disputa ganada tras un contracargo no devuelve las Anclas sola: genera una alerta para decisión manual.
