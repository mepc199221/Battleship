# Modo online · plan y pendientes

Rama de trabajo: **`main-online`** (aislada de `main`). Las funciones van en ramas `online/<tema>` y se fusionan por PR a `main-online`.

## Objetivo
Cuentas con Google, amigos con presencia en línea, salas por enlace (1 contra 1), ranking entre amigos y chat.

## Arquitectura propuesta
- Servidor Node + TypeScript con WebSocket en `server/`, reutilizando `src/engine/` (motor puro).
- El servidor es la autoridad: guarda los tableros y solo emite resultados de disparos.
- Base de datos: Postgres (Supabase/Neon) o SQLite con volumen; migraciones versionadas.
- Login: Google Identity Services en el cliente; el servidor verifica el ID token (`google-auth-library`) y emite una sesión por cookie httpOnly + SameSite.
- Cliente cargado desde GitHub Pages u otro host; API y WebSocket en el dominio del servidor (CORS y orígenes permitidos explícitos).

## Pendientes

### Decisiones tuyas
- [ ] Alojamiento del servidor y de la base de datos (y quién paga).
- [ ] Dominio y HTTPS (obligatorio para el login con Google y la cookie segura).
- [ ] Crear el proyecto en Google Cloud: pantalla de consentimiento OAuth, ID de cliente web, orígenes autorizados.
- [ ] Alcance inicial: 1 contra 1 primero, o hasta 4 jugadores desde el inicio.
- [ ] Edad mínima y texto de política de privacidad / términos.
- [ ] Qué hacer con la memoria de la IA en cuentas: ¿por cuenta o solo local?

### Fase 0 · Base
- [ ] Estructura `server/` con build y script `npm run server:dev`.
- [ ] Esquema de datos: usuarios, sesiones, amistades, partidas, jugadores de partida, mensajes, ligas.
- [ ] Variables de entorno y gestión de secretos (nunca en el repo).
- [ ] Login con Google, cierre de sesión, borrado de cuenta.
- [ ] Despliegue de prueba y workflow de CI para el servidor.

### Fase 1 · Perfil, amigos y presencia
- [ ] Perfil con apodo único, avatar/general y estadísticas.
- [ ] Código de amigo, búsqueda por apodo y enlace de invitación.
- [ ] Solicitudes, aceptar/rechazar, bloquear.
- [ ] Presencia en tiempo real (en línea, en partida, ausente) con latidos y expiración.

### Fase 2 · Salas y partida online
- [ ] Crear sala y enlace corto `/sala/CÓDIGO`; entrar con cuenta.
- [ ] Máquina de estados: esperando, desplegando, listos, batalla, terminada.
- [ ] Validar despliegue y disparos en el servidor; sorteo del primer turno.
- [ ] Tiempo por turno, reconexión, abandono y revancha.
- [ ] Retar a un amigo desde la lista de amigos.
- [ ] Pruebas E2E con dos navegadores y de desconexión.

### Fase 3 · Chat
- [ ] Chat de sala, privado entre amigos y de liga.
- [ ] Mensajes rápidos y emojis; entrega en tiempo real y pendientes offline.
- [ ] Límites de longitud/frecuencia, filtro de insultos, silenciar, bloquear, reportar.
- [ ] Retención de mensajes y política de borrado.

### Fase 4 · Ranking
- [ ] Puntuación Elo y registro de resultados solo desde el servidor.
- [ ] Ranking entre amigos (semanal e histórico) y ligas privadas con código.
- [ ] Historial de partidas por jugador y conexión con la bitácora de Obsidian.
- [ ] Defensas contra amaño (partidas repetidas entre las mismas cuentas, abandonos).

### Fase 5 · Extras
- [ ] Salas de 3 a 4 jugadores (reusar `versus.ts`) y espectadores.
- [ ] Notificaciones y logros.
- [ ] Revisión de UX con `/ux-review` y auditoría con `/security-audit` antes de publicar.

### Seguridad y cumplimiento (transversal)
- [ ] Limitar tasa de peticiones y de mensajes WebSocket; validar todo el input.
- [ ] Orígenes permitidos, cookies `Secure` + `HttpOnly` + `SameSite`, protección CSRF.
- [ ] No exponer el correo de nadie; cifrado en tránsito; copias de seguridad de la base de datos.
- [ ] Exportar y borrar los datos de una cuenta a petición.
- [ ] Moderación mínima y canal de reportes.

## Skills de diseño instalados (solo en esta rama)
Ver `.claude/third_party/ORIGEN.md`. Úsalos así: `/ux-design` para las pantallas de lobby, amigos y chat; `/ux-review` para validarlas; `/security-audit` antes de abrir el multijugador; `/team-live-ops` para temporadas y ranking.
