## ADDED Requirements

### Requirement: Compra atómica e idempotente
El sistema SHALL ejecutar `comprar` con `art_comprar` en una transacción que bloquea la fila de saldo, toma el precio del catálogo, descuenta, registra libro, inventario y compra, y SHALL devolver el mismo resultado para una `idem_key` repetida sin cobrar de nuevo.

#### Scenario: Compra válida
- **WHEN** un usuario con saldo suficiente compra un artículo disponible
- **THEN** el saldo baja el precio del catálogo, el inventario sube y responde `{ ok, balance, owned, replay: false }`

#### Scenario: Saldo insuficiente
- **WHEN** el saldo no alcanza
- **THEN** responde 402 `insufficient_funds` y no cambia nada

#### Scenario: Reintento con la misma clave
- **WHEN** la petición se repite con la misma `idem_key`
- **THEN** responde el resultado original con `replay: true` y no vuelve a cobrar

#### Scenario: Doble gasto concurrente
- **WHEN** dos compras distintas simultáneas solo caben una vez en el saldo
- **THEN** una tiene éxito y la otra responde `insufficient_funds`; el saldo nunca es negativo

#### Scenario: Precio manipulado
- **WHEN** el cuerpo incluye `price` o `balance`
- **THEN** responde 400 `invalid_request` y no cobra

#### Scenario: Cantidad hostil
- **WHEN** `qty` es 0, negativa, decimal, mayor de 99 o no numérica
- **THEN** responde 400 `invalid_request`

#### Scenario: Máximo y permanentes
- **WHEN** la compra supera `max_stock` o repite un permanente
- **THEN** responde 409 `max_stock_reached` o `already_owned`

#### Scenario: Artículo no disponible
- **WHEN** el artículo está inactivo o fuera de su ventana
- **THEN** responde 409 `item_unavailable`

#### Scenario: Límite de ritmo
- **WHEN** supera 20 compras por minuto
- **THEN** responde 429 `rate_limited` con `retry_after_s`

### Requirement: Inventario y equipado
El sistema SHALL guardar el inventario por usuario con lectura propia y SHALL permitir equipar solo cosméticos poseídos en su ranura (`casco`, `estela`, `hundimiento`).

#### Scenario: Equipar
- **WHEN** equipa un cosmético poseído en la ranura correcta
- **THEN** queda equipado y sustituye al anterior de esa ranura

#### Scenario: Artículo ajeno o ranura errónea
- **WHEN** intenta equipar algo que no posee o en una ranura incorrecta
- **THEN** responde 403 `not_owned` o 400 `slot_mismatch`

#### Scenario: Desequipar
- **WHEN** envía `item_id: null`
- **THEN** la ranura queda vacía

#### Scenario: Sin escritura directa
- **WHEN** un cliente inserta o actualiza `inventory`, `equipment` o `purchases`
- **THEN** la base lo rechaza

#### Scenario: Borrado de cuenta
- **WHEN** se borra la cuenta
- **THEN** saldo, libro, inventario, compras y equipo se eliminan en cascada
