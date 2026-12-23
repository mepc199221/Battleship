## ADDED Requirements

### Requirement: Captura de errores y trazas
El cliente y las funciones de `api/` SHALL enviar a Sentry los errores no controlados y trazas de rendimiento, etiquetados con el entorno (`qa` o `production`) y con el commit como release.

#### Scenario: Error en el cliente
- **WHEN** ocurre una excepción no controlada en la interfaz de QA
- **THEN** aparece en Sentry con entorno `qa`, release del commit y stack legible gracias a los source maps

#### Scenario: Traza de punta a punta
- **WHEN** el cliente llama a una función de `api/` que falla
- **THEN** la traza del cliente y la de la función quedan enlazadas en Sentry

### Requirement: Privacidad en las trazas
Los eventos enviados a Sentry SHALL identificar al usuario solo por su id interno y SHALL eliminar correos, nombres y tokens de cabeceras, cuerpos y URLs.

#### Scenario: Evento con datos personales
- **WHEN** un evento contiene un correo o un encabezado de autorización
- **THEN** esos valores se eliminan antes de enviarse

#### Scenario: Usuario identificado
- **WHEN** hay una sesión iniciada
- **THEN** el evento lleva únicamente el id interno del usuario

### Requirement: Sentry desactivado donde no corresponde
Sentry SHALL permanecer desactivado en las pruebas Playwright, en desarrollo local y cuando no haya DSN configurado, sin afectar al funcionamiento del juego.

#### Scenario: Ejecución de la suite de pruebas
- **WHEN** corre la suite de Playwright
- **THEN** no se envía ningún evento a Sentry

#### Scenario: Sin DSN
- **WHEN** la aplicación arranca sin DSN
- **THEN** inicia sin errores ni avisos al usuario
