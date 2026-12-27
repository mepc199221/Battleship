## Contexto

Diseño detallado en `docs/historia/DISENO.md` (reglas, números, contrato). Este documento resume las decisiones que gobiernan la implementación y las que cambiaron al construirla.

## Decisiones

1. **Motor compartido y determinista.** `simular_ruta({semilla, nivel, disparos, carriles})` no usa `Math.random` ni `Date`; el servidor lo reejecuta con los eventos enviados y descarta cualquier puntuación del cliente. Alternativa descartada: confiar en el cliente y solo limitar valores máximos (trampa trivial).
2. **Semilla del servidor.** `inicio` genera la semilla con `crypto.randomInt` y fija el nivel desde el catálogo; el cliente no escoge ruta fácil.
3. **Una función serverless** (`api/historia/[accion].ts`) por el límite de funciones del plan Hobby.
4. **Escritura atómica.** `historia_registrar_fin()` (SECURITY DEFINER, `search_path` vacío, solo `service_role`) cierra la partida y actualiza el progreso en una transacción; un índice único parcial garantiza una sola partida en curso por usuario.
5. **Apuntado.** El acierto lo decide el motor con una elipse en pantalla (igual en cliente y servidor); el raycasting de three.js solo resalta la mira.
6. **Ruta en dos partes y jefe.** El barco está en uno de tres carriles; el jefe aparece 20 s antes del final y se queda lanzando misiles; sigue vivo 25 s después del final = derrota. Se suavizaron las oleadas del nivel 3 (ni el bot perfecto sin esquivar podía completarlo).
7. **Puntuación.** Los bonus de casco y precisión solo cuentan si se completa la ruta.
8. **Sesión.** `hay_sesion()` reutiliza la sesión guardada del navegador (`ba_online_session`); no hay renovación de token en el cliente: si caducó, el servidor responde 401 y la ruta se juega sin guardar con aviso.

## Riesgos

- Bot que dispara con precisión: indetectable por reejecución; riesgo aceptado y documentado.
- Carrera en `inicio`: dos peticiones simultáneas pueden dar 500 en la segunda en vez de un error limpio.
- No hay duración máxima de una partida abierta (solo mínimo del 80 %).
- Límite de inicios por usuario, no por IP.
- El 3D no se ha medido en GPU modesta ni en móviles reales.
