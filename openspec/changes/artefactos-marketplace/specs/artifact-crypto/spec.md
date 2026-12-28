## ADDED Requirements

### Requirement: Cifrado de campos sensibles con clave por usuario
El sistema SHALL guardar cifrados, con AES-256-GCM y un nonce aleatorio de 96 bits único por cifrado, los datos sensibles del libro de movimientos, de las compras, de los pedidos y de las recargas (referencias, contexto, importes y moneda reales, datos del pago), usando una clave por usuario derivada con HKDF-SHA-256 de la clave maestra `CIFRADO_MAESTRA` con `info` = identificador del usuario + propósito + versión de clave, mediante `cifrar_para_usuario` y `descifrar_para_usuario`.

#### Scenario: Ida y vuelta
- **WHEN** se cifra un dato para un usuario y propósito y se descifra con los mismos
- **THEN** se recupera el dato original

#### Scenario: Nonce único
- **WHEN** se cifra el mismo dato dos veces
- **THEN** los paquetes son distintos (nonce distinto)

#### Scenario: Registro copiado a otro usuario
- **WHEN** se intenta descifrar el paquete de un usuario con el identificador de otro, o con otro propósito
- **THEN** falla la autenticación (AAD) y no se devuelve ningún dato

#### Scenario: Paquete alterado
- **WHEN** se modifica un byte del texto cifrado o de la etiqueta
- **THEN** el descifrado falla

#### Scenario: Sin clave maestra
- **WHEN** `CIFRADO_MAESTRA` no está definida o es inválida
- **THEN** las acciones de artefactos que la necesitan responden error interno genérico y no escriben nada (falla cerrada, sin valor por defecto)

### Requirement: Versionado y rotación de clave
Cada paquete y cada fila cifrada SHALL llevar la versión de clave `kv`; la versión vigente cifra y las anteriores solo descifran.

#### Scenario: Rotación
- **WHEN** se añade una versión nueva de la clave maestra
- **THEN** los datos antiguos siguen descifrando y los nuevos usan la versión vigente

### Requirement: Seudónimo de trazabilidad e índice ciego
El sistema SHALL derivar con HMAC-SHA-256 un seudónimo estable por usuario (`seudonimo_usuario`) para registros, Sentry y métricas internas, y un índice ciego determinista por referencia para garantizar unicidad e idempotencia sin guardar la referencia en claro.

#### Scenario: Estabilidad
- **WHEN** se calcula el seudónimo dos veces para el mismo usuario y propósito
- **THEN** el valor es idéntico y distinto del de otro usuario o de otro propósito

#### Scenario: Registros sin identificadores
- **WHEN** se ejecuta el flujo de compra, recompensa y recarga con registros capturados
- **THEN** ningún registro, mensaje de error, evento de Sentry ni métrica contiene el id real del usuario, saldos, importes ni referencias de transacción

### Requirement: Nada sensible en el código
El repositorio SHALL NOT contener identificadores de usuario reales, correos, saldos, importes de transacciones ni secretos; las pruebas usan datos sintéticos generados en ejecución.

#### Scenario: Revisión automática
- **WHEN** corre la prueba que recorre el repositorio
- **THEN** no encuentra uuid de usuarios reales, correos ni cadenas con forma de secreto en el código ni en los fixtures

### Requirement: Aditivo y sin regresiones
El cifrado SHALL aplicarse solo a datos nuevos; las tablas y flujos existentes (salas, chat, ranking, historia, sesión, perfiles) SHALL NOT cifrarse de nuevo ni migrarse.

#### Scenario: Suite existente
- **WHEN** se ejecuta la suite de pruebas existente tras la fase
- **THEN** pasa sin cambios en su comportamiento esperado
