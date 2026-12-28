## ADDED Requirements

### Requirement: Saldo y libro inmutable
El sistema SHALL guardar el saldo de Anclas en `wallets` con `check (balance >= 0)` y cada variación como una fila de `wallet_ledger` creada en la misma transacción; el libro SHALL ser de solo inserción.

#### Scenario: Lectura propia
- **WHEN** un usuario pide `GET /api/artefactos/saldo`
- **THEN** recibe su saldo, lo ganado hoy, el tope diario, la racha y si puede reclamar la bonificación

#### Scenario: Libro inmutable
- **WHEN** cualquier rol intenta actualizar o borrar una fila del libro
- **THEN** la base lanza excepción

#### Scenario: Conciliación
- **WHEN** se ejecuta `art_conciliar()`
- **THEN** el saldo de cada usuario coincide con la suma de sus movimientos y ninguno es negativo

#### Scenario: Aislamiento
- **WHEN** un usuario consulta `wallets` o `wallet_ledger`
- **THEN** solo ve sus filas; `anon` no ve nada

### Requirement: Recompensas únicas y con tope
El sistema SHALL acreditar cada recompensa una sola vez por hecho (`unique (user_id, reason, ref_type, ref_id)`) y SHALL aplicar un tope global de 400 Anclas por día UTC (excluidas bonificación, compras y ajustes) y los topes por razón del diseño.

#### Scenario: Reintento de `fin`
- **WHEN** se reintenta el cierre de una ruta ya pagada
- **THEN** no se acredita de nuevo

#### Scenario: Tope diario
- **WHEN** el usuario ya ganó 400 hoy y completa otra ruta
- **THEN** se acredita 0 y la respuesta indica `tope_diario: true`

#### Scenario: Sin pago por derrota ni por la computadora
- **WHEN** termina una derrota de historia o una partida contra computadora
- **THEN** no se acredita nada

#### Scenario: Victoria online clásica
- **WHEN** una sala `clasica` termina con ≥ 5 disparos totales
- **THEN** el ganador recibe 30 y el perdedor 8, hasta 10 partidas premiadas por día y 3 contra el mismo rival

#### Scenario: Sala «artefactos»
- **WHEN** termina una sala `artefactos`
- **THEN** los premios son el 50 % y no cuentan para el ranking

### Requirement: Bonificación diaria
El sistema SHALL permitir una reclamación por día UTC con importes 25,25,30,30,40,40,75 según la racha y reiniciar la racha si se salta un día.

#### Scenario: Primera reclamación del día
- **WHEN** reclama por primera vez hoy
- **THEN** se acredita el importe de su racha y `can_claim` pasa a falso

#### Scenario: Segunda reclamación
- **WHEN** reclama otra vez el mismo día (también en paralelo)
- **THEN** responde 409 `already_claimed` y no se acredita dos veces

### Requirement: Origen del movimiento y referencia idempotente
Cada fila del libro SHALL llevar un `origen` ∈ ganada, compra, regalo, reembolso, ajuste, gasto y una referencia externa representada solo por su índice ciego (`ref_idx`), con `unique (user_id, reason, ref_idx)`.

#### Scenario: Origen registrado
- **WHEN** se acredita una recompensa de historia
- **THEN** la fila tiene `origen = 'ganada'` y una referencia que no aparece en claro

#### Scenario: Mismo hecho dos veces
- **WHEN** se intenta acreditar dos veces el mismo hecho (misma referencia)
- **THEN** la segunda acreditación es 0 y no hay fila nueva

### Requirement: Sin dinero real hasta la Fase de recargas
Hasta que exista la Fase 4, el sistema SHALL NOT vender ni canjear Anclas con dinero real y SHALL NOT permitir transferirlas entre cuentas.

#### Scenario: Sin transferencias
- **WHEN** se revisa la API
- **THEN** no existe acción para enviar Anclas o artículos a otra cuenta

#### Scenario: Sin recargas antes de la Fase 4
- **WHEN** se llama a una acción de recarga antes de la Fase 4
- **THEN** responde 404 `not_found`

### Requirement: Moneda traducible
El cliente SHALL mostrar el nombre y el símbolo de la moneda mediante claves de traducción (`moneda.nombre`, `moneda.simbolo`), sin cadenas escritas a mano en componentes.

#### Scenario: Cambio de idioma
- **WHEN** el idioma es inglés
- **THEN** la moneda se muestra como «Anchors» con el símbolo ⚓
