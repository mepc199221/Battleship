## ADDED Requirements
Capacidad de la **Fase 4**. No se implementa antes de cerrar las Fases 1–3 y la decisión del dueño sobre país, moneda y pasarela.

### Requirement: Paquetes y carrito
El sistema SHALL ofrecer paquetes de Anclas con precio, moneda y bonificación definidos solo en `recarga_paquetes` (servidor), crear un pedido por intento y devolver la URL de pago alojada por la pasarela; el cliente nunca envía importes.

#### Scenario: Crear pedido
- **WHEN** un usuario con términos aceptados elige un paquete
- **THEN** se crea un pedido `pendiente` con el precio de la tabla y recibe la URL de pago

#### Scenario: Importe manipulado
- **WHEN** el cuerpo incluye un importe o unas Anclas
- **THEN** responde 400 `invalid_request` y no crea pedido

#### Scenario: Términos sin aceptar
- **WHEN** crea un pedido sin haber aceptado la versión vigente de los términos
- **THEN** responde 403 `terms_required`

### Requirement: Verificación en el servidor
El sistema SHALL pasar un pedido a `pagado` solo tras validar la firma del webhook y consultar a la API de la pasarela el pago por su id, comprobando estado aprobado, importe, moneda y referencia del pedido; SHALL NOT confiar en ninguna señal del cliente.

#### Scenario: Pago válido
- **WHEN** llega un webhook firmado de un pago aprobado que coincide con el pedido
- **THEN** el pedido pasa a `pagado` y se acreditan las Anclas con `origen = 'compra'`

#### Scenario: Firma inválida
- **WHEN** la firma no es válida
- **THEN** responde 401 y no cambia nada

#### Scenario: Importe o moneda distintos
- **WHEN** la consulta a la pasarela no coincide con el pedido
- **THEN** no se acredita, el pedido queda marcado para revisión y se registra una alerta sin datos personales

#### Scenario: Cliente que dice haber pagado
- **WHEN** el cliente llama a `recarga_estado` tras volver de la pasarela sin que haya webhook
- **THEN** el estado sigue `pendiente` (se puede consultar a la pasarela por el servidor, nunca aceptar el aviso del cliente)

### Requirement: Idempotencia, reintentos y atomicidad
El sistema SHALL acreditar cada pago una sola vez (evento y pago únicos por índice ciego) en una única transacción que bloquea pedido y saldo, y SHALL responder 200 a eventos duplicados.

#### Scenario: Webhook duplicado o simultáneo
- **WHEN** el mismo evento llega dos veces o en paralelo
- **THEN** las Anclas se acreditan una sola vez

#### Scenario: Fallo a mitad
- **WHEN** falla la transacción de acreditación
- **THEN** no queda movimiento ni cambio de estado y el reintento de la pasarela lo completa

#### Scenario: Eventos fuera de orden
- **WHEN** llega «reembolsado» antes que «aprobado»
- **THEN** el estado final se resuelve consultando el estado real en la pasarela

### Requirement: Estados, reembolsos y contracargos
El pedido SHALL tener los estados `pendiente`, `pagado`, `fallido`, `reembolsado`, `contracargo` y `expirado`; ante reembolso o contracargo el sistema SHALL descontar las Anclas de ese pedido hasta el saldo disponible y registrar el faltante como deuda que bloquea recargas y compras de artículos hasta saldarse con Anclas ganadas.

#### Scenario: Contracargo con saldo suficiente
- **WHEN** hay contracargo y el saldo cubre las Anclas del pedido
- **THEN** se descuentan y el pedido pasa a `contracargo`

#### Scenario: Contracargo con Anclas ya gastadas
- **WHEN** el saldo no alcanza
- **THEN** el saldo queda en 0, la deuda registra el faltante y no se retiran los artículos comprados

#### Scenario: Reincidencia
- **WHEN** el usuario acumula dos contracargos
- **THEN** sus recargas quedan bloqueadas para revisión manual

#### Scenario: Pedido expirado pagado tarde
- **WHEN** un pedido `expirado` recibe un pago aprobado
- **THEN** se acredita una vez tras la verificación, o se reembolsa según la política, y queda en el libro

### Requirement: Límites y antifraude
El sistema SHALL limitar a 3 recargas por día, US$ 50 por día y US$ 200 por mes (o su equivalente en la moneda de cobro), exigir 24 h de antigüedad de la cuenta para la primera recarga, expirar pedidos pendientes a los 60 minutos y aplicar límites por usuario y por IP con hash.

#### Scenario: Tope diario
- **WHEN** supera el tope diario
- **THEN** responde 429 `rate_limited` con `retry_after_s` y no crea pedido

#### Scenario: Cuenta nueva
- **WHEN** una cuenta de menos de 24 h intenta su primera recarga
- **THEN** responde 403 `account_too_new`

### Requirement: Menores y términos legales
El sistema SHALL exigir aceptar los Términos de recarga (mayoría de edad o autorización de madre, padre o tutor), guardando solo la versión y la fecha, y SHALL publicar términos, política de privacidad y política de reembolsos antes de abrir las recargas.

#### Scenario: Aceptación
- **WHEN** acepta los términos
- **THEN** se guarda la versión y la fecha, y no se guardan edad ni datos de tarjeta

### Requirement: Recibos y conciliación
El sistema SHALL mostrar al usuario su historial de recargas (fecha, paquete, importe, estado, referencia corta, descifrados solo para su dueño) y SHALL conciliar una vez al día los pagos de la pasarela contra pedidos y libro, protegiendo la acción con `CRON_SECRET`.

#### Scenario: Webhook perdido
- **WHEN** la conciliación encuentra un pago aprobado sin pedido pagado
- **THEN** lo acredita una vez tras verificarlo

#### Scenario: Diferencia de saldo
- **WHEN** el saldo no coincide con la suma del libro
- **THEN** se registra una alerta y no se corrige automáticamente

#### Scenario: Cron sin secreto
- **WHEN** se llama a `conciliar` sin `CRON_SECRET`
- **THEN** responde 401

### Requirement: Secretos y pruebas
Las claves de la pasarela, el secreto del webhook y `CRON_SECRET` SHALL existir solo como variables de entorno del servidor; las pruebas SHALL usar la pasarela en modo de pruebas.

#### Scenario: Sin secretos expuestos
- **WHEN** se revisan el repositorio, el paquete del navegador y los registros
- **THEN** no contienen ningún secreto de la pasarela
