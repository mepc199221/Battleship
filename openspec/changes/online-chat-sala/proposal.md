## Why

Dos jugadores en una sala online necesitan comunicarse durante la partida (felicitar un buen disparo, coordinar una revancha). Sin un chat integrado acaban usando apps externas, y un chat sin protecciones abre la puerta al abuso. Es parte del MVP de 1 semana.

## What Changes

- Chat de texto dentro de la sala, visible durante el despliegue, la batalla y al terminar la partida.
- Mensajes de hasta 280 caracteres, guardados en `room_messages` y entregados en tiempo real por el evento `chat` del canal `room:<code>`.
- Límites de frecuencia: 1 mensaje por segundo y 20 por minuto por jugador, aplicados en el servidor.
- Filtro básico de insultos aplicado en el servidor antes de guardar.
- Mensajes rápidos y emojis para responder con un toque (útil en móvil).
- Silenciar al otro jugador (solo afecta lo que ve quien silencia) y reportar un mensaje.
- Todo texto se muestra siempre escapado, nunca como HTML.
- Endpoints nuevos bajo `api/rooms/` para enviar mensajes y reportar; el cliente no escribe `room_messages` directamente.

## Capabilities

### New Capabilities
- `room-chat`: envío, entrega, límites, filtrado, silenciado y reporte de mensajes dentro de una sala 1 contra 1.

### Modified Capabilities
<!-- Ninguna: no cambian requisitos de capacidades existentes. -->

## Fuera de alcance

- Chat privado entre amigos y chat de liga (segunda etapa).
- Moderación avanzada (revisión humana, sanciones automáticas, listas de palabras por idioma).
- Mensajes de voz, imágenes, archivos o enlaces enriquecidos.
- Historial de chat tras archivar la sala más allá de la retención definida en el diseño.

## Impacto

- **Datos:** tabla `room_messages` (ya definida en `docs/online/CONTRATOS.md`) y una tabla `chat_reports`.
- **API:** `POST /api/rooms/chat` y `POST /api/rooms/chat/report` (extienden el contrato; actualizar `docs/online/CONTRATOS.md`).
- **Cliente:** panel de chat en la pantalla de sala, mensajes rápidos y control de silenciar.
- **Seguridad y privacidad:** lectura y escritura restringida a los dos participantes por RLS; el contenido se trata como no confiable (escapado); no se envía a Sentry el texto de los mensajes; los reportes guardan solo el id del mensaje y del reportante.
