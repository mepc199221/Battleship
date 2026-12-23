## Context

La sala ya existe como `rooms` con canal Realtime `room:<code>` (ver `docs/online/CONTRATOS.md`). El proyecto prioriza que el cliente nunca sea de confianza: los mensajes pasan por una función serverless que valida, filtra, limita y guarda; luego se difunde por Realtime. La interfaz sigue el estilo radar existente y debe funcionar en móvil.

## Goals / Non-Goals

**Goals:**
- Chat de sala seguro, simple y probado con dos navegadores.
- Límites y filtro aplicados en el servidor, no en el cliente.
- Nada de contenido de mensajes en Sentry ni en registros.

**Non-Goals:**
- Chat privado, de liga, moderación humana o sanciones automáticas.
- Notificaciones push o mensajes sin conexión fuera de la sala.

## Decisions

- **Escritura solo por API:** `POST /api/rooms/chat` valida participación, longitud, frecuencia y filtro, inserta en `room_messages` con la clave de servicio y emite el evento `chat`. RLS permite solo `SELECT` a participantes; no hay política de `INSERT` para clientes. Alternativa descartada: insertar desde el cliente con RLS, porque no permite limitar frecuencia ni filtrar de forma fiable.
- **Límite de frecuencia:** se calcula consultando los mensajes recientes del jugador en la misma sala (último mensaje y conteo de 60 s), sin servicios externos. Es suficiente para 2 jugadores; si crece, pasar a un almacén en memoria.
- **Filtro de insultos:** lista corta en `src/engine/` o en un módulo compartido, normalizando mayúsculas y acentos y comparando por palabra completa, para evitar falsos positivos. Se enmascara con asteriscos en lugar de rechazar.
- **Silenciar:** solo en el cliente, guardado en `localStorage` por sala. No cambia datos del servidor y no avisa al otro jugador.
- **Reportes:** tabla `chat_reports(id, message_id, reporter_id, reason, created_at)` con unicidad por `(message_id, reporter_id)`; solo el servidor escribe; nadie del cliente la lee.
- **Escapado:** React renderiza texto como texto; se prohíbe `dangerouslySetInnerHTML` en el chat y hay una prueba que lo verifica.
- **Mensajes rápidos y emojis:** lista fija en el cliente; se envían como mensajes normales.
- **Historial:** al entrar o reconectar, se cargan los últimos 50 mensajes; la retención es de 30 días tras terminar la sala.
- **Privacidad en Sentry:** se filtra el cuerpo de las peticiones de `/api/rooms/chat` en `beforeSend`.

## Risks / Trade-offs

- El filtro por lista deja pasar insultos creativos; se acepta en el MVP y se mejora en la segunda etapa.
- El cálculo de frecuencia con consultas añade una lectura por mensaje; con 2 jugadores es despreciable.
- Silenciar solo en el cliente se pierde al cambiar de dispositivo; aceptable para el MVP.
- Requiere que las migraciones de `room_messages` y las políticas RLS existan antes (dependencia con `online-salas-partida`).
