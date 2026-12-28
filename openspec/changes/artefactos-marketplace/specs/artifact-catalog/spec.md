## ADDED Requirements

### Requirement: Catálogo con precios del servidor
El sistema SHALL mantener el catálogo en `item_catalog` (id, categoría, rareza, precio, modos, permanencia, `max_stock`, disponibilidad) y SHALL tomar siempre el precio de esa tabla, nunca del cliente.

#### Scenario: Listar el catálogo
- **WHEN** un usuario autenticado pide `GET /api/artefactos/catalogo`
- **THEN** recibe solo artículos `active` y dentro de su ventana de fechas, con `owned`, `equipped` y `available` calculados para él

#### Scenario: Filtrar por modo y categoría
- **WHEN** pide `?kind=poder&mode=historia`
- **THEN** recibe solo poderes aplicables a historia

#### Scenario: Sin sesión
- **WHEN** se llama sin token válido
- **THEN** responde 401 `unauthenticated`

#### Scenario: Cliente sin escritura
- **WHEN** un cliente intenta insertar o actualizar `item_catalog` con su token
- **THEN** la base lo rechaza (sin política ni privilegio de escritura)

### Requirement: Rareza y límites coherentes
El sistema SHALL garantizar con restricciones que cada artículo tiene precio > 0, rareza válida, modos dentro de `historia|cpu|online`, `max_stock ≥ 1` y que los permanentes tienen `max_stock = 1`.

#### Scenario: Artículo inválido
- **WHEN** una migración intenta insertar un artículo con precio 0
- **THEN** falla la restricción `check`

### Requirement: Catálogo de la Fase 1 alineado con el motor de historia
Los ids `reparacion` y `radio` SHALL coincidir con los objetos recogibles del modo historia y su efecto SHALL leerse de las constantes del motor, no duplicarse.

#### Scenario: Cambio de constante
- **WHEN** la Fase 0 cambia el daño de Radio en el motor
- **THEN** la tienda y la simulación del servidor usan el nuevo valor sin tocar el catálogo
