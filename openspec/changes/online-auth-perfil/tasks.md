## 1. Prototipo y configuración de Auth

- [ ] 1.1 Prototipo del día 1 `scripts/prototipo_auth.mjs`: crear con `auth.admin.createUser` un usuario `prueba_dia1@jugadores.interno` en el proyecto QA y entrar con `signInWithPassword` (agente: online-backend-BS-dev). Criterio: si funciona se fija `AUTH_EMAIL_DOMAIN=jugadores.interno`; si Supabase rechaza el dominio, se documenta el error y se fija un dominio propio. Verificación: salida real del script pegada en `docs/online/SETUP.md`.
- [ ] 1.2 Desactivar el alta pública en Supabase (`enable_signup = false`) y la confirmación de correo, y documentarlo en `docs/online/SETUP.md` (agente: online-backend-BS-dev). Criterio: `supabase.auth.signUp` con la clave anónima falla. Verificación: script `scripts/prueba_signup_bloqueado.mjs` contra QA.
- [ ] 1.3 Crear el sitio de Turnstile para QA y producción y añadir `AUTH_EMAIL_DOMAIN`, `TURNSTILE_SECRET_KEY`, `VITE_TURNSTILE_SITE_KEY` y `AUTH_IP_SALT` a `.env.example` y a `docs/online/SETUP.md` (agente: online-backend-BS-dev). Criterio: `npm run env:check` pasa con las variables nuevas. Verificación: ese script. Requiere cuenta de Cloudflare del dueño.

## 2. Base de datos

- [ ] 2.1 Migración `0002_profiles.sql`: tabla `profiles` con restricción de patrón del apodo, índice único `lower(nickname)`, `friend_code` y `general_seed` (agente: online-backend-BS-dev). Criterio: aplica en limpio y rechaza apodos inválidos o duplicados. Verificación: pruebas SQL en `supabase/tests/profiles.sql`.
- [ ] 2.2 Trigger de alta automática de perfil con `nickname` desde `user_metadata.usuario` y `friend_code` único (agente: online-backend-BS-dev). Criterio: cada usuario nuevo tiene perfil y código distinto. Verificación: prueba SQL que crea 200 usuarios sin colisión.
- [ ] 2.3 Políticas RLS y vista `public_profiles` sin datos de contacto; `update` limitado a `general_seed` (agente: online-backend-BS-dev). Criterio: lectura para autenticados, edición solo propia y solo de la semilla, sin insert/delete de cliente. Verificación: pruebas SQL con tres roles (anónimo, propietario, otro).
- [ ] 2.4 Migración `0003_auth_attempts.sql` con la tabla `auth_attempts` accesible solo con la clave de servicio (agente: online-backend-BS-dev). Criterio: el cliente anónimo y el autenticado no pueden leerla ni escribirla. Verificación: prueba SQL con tres roles.
- [ ] 2.5 Prueba de que el borrado de un usuario elimina su perfil en cascada y libera su usuario (agente: online-seguridad-BS-tester-qa). Criterio: no quedan filas huérfanas y el usuario se puede registrar de nuevo. Verificación: prueba SQL.

## 3. Funciones de servidor

- [ ] 3.1 Crear `api/_lib/auth_usuario.ts` con validación y normalización del usuario, validación de la clave con lista de claves comunes y construcción del correo técnico (agente: online-backend-BS-dev). Criterio: cubre todos los escenarios de formato de usuario y de calidad de clave. Verificación: pruebas unitarias `tests/unit/auth_usuario.spec.ts`.
- [ ] 3.2 Crear `api/_lib/turnstile.ts` que verifica el token en el servidor y falla cerrado si Turnstile no responde (agente: online-backend-BS-dev). Criterio: sin token o con token inválido devuelve `antibot_invalido`. Verificación: pruebas unitarias con `fetch` simulado.
- [ ] 3.3 Crear `api/_lib/limite_intentos.ts` con espera exponencial por usuario e IP (hash con sal), tope de 15 min y reinicio tras acceso correcto (agente: online-backend-BS-dev). Criterio: 3 fallos seguidos bloquean aunque la clave sea correcta. Verificación: pruebas unitarias con reloj simulado.
- [ ] 3.4 Crear `POST /api/auth/register` con Turnstile, límite de 5 registros por hora por IP, `admin.createUser` y respuesta con sesión (agente: online-backend-BS-dev). Criterio: cubre los escenarios de registro; usuario duplicado devuelve «Ese usuario ya está en uso». Verificación: pruebas unitarias con cliente admin simulado.
- [ ] 3.5 Crear `POST /api/auth/login` con límite de intentos, error único `credenciales_invalidas` y acceso ficticio para igualar tiempos si el usuario no existe (agente: online-backend-BS-dev). Criterio: respuestas idénticas para usuario inexistente y clave incorrecta. Verificación: prueba unitaria que compara cuerpo y código, y comprueba que la diferencia de tiempo es menor que 50 ms con dobles.
- [ ] 3.6 Crear `POST /api/auth/change-password` que valida la clave actual, cambia la clave y cierra las demás sesiones (agente: online-backend-BS-dev). Criterio: la sesión actual sigue válida y las otras dejan de serlo. Verificación: prueba de integración en QA con dos sesiones.
- [ ] 3.7 Crear `POST /api/auth/logout-all` con `signOut(jwt, 'global')` (agente: online-backend-BS-dev). Criterio: 401 sin token y todas las sesiones caducan. Verificación: prueba de integración en QA.
- [ ] 3.8 Crear `DELETE /api/account` que exige JWT, clave actual y confirmación del usuario, y borra solo al usuario del token (agente: online-backend-BS-dev). Criterio: 401 sin token y nunca acepta un id del cuerpo. Verificación: pruebas unitarias con cliente admin simulado.
- [ ] 3.9 Ampliar el `beforeSend` común para eliminar `clave`, `password`, `clave_actual`, `clave_nueva` y el token de Turnstile de cuerpos, extras y breadcrumbs (agente: online-backend-BS-dev). Criterio: un evento sintético con esos campos sale limpio. Verificación: prueba unitaria.

## 4. Cliente

- [ ] 4.1 Crear `src/services/auth.ts` y el hook `use_session` con estados cargando, anónimo y listo, y `setSession` con los tokens recibidos (agente: online-frontend-BS-dev). Criterio: recargar conserva la sesión. Verificación: pruebas unitarias con cliente simulado.
- [ ] 4.2 Crear `LoginPage` con pestañas «Entrar» y «Crear cuenta», estados de carga y error, mensaje único para credenciales inválidas y cuenta regresiva cuando hay `429` (agente: online-frontend-BS-dev). Criterio: nunca revela si el usuario existe. Verificación: prueba E2E con el doble de auth.
- [ ] 4.3 Crear el formulario de registro con validación local del usuario, medidor de reglas de la clave, widget de Turnstile y aviso «sin Gmail vinculado no podrás recuperar tu clave» (agente: online-frontend-BS-dev). Criterio: refleja las reglas 3-14 y 8+ y duplicado. Verificación: prueba E2E y unitaria de la validación.
- [ ] 4.4 Crear `ProfilePage` con usuario, código de amigo copiable, semilla del general con vista previa, cambio de clave, «Cerrar sesión» y «Cerrar sesión en todos los dispositivos» y el aviso de Gmail (agente: online-frontend-BS-dev). Criterio: los cambios se guardan y reflejan. Verificación: prueba E2E.
- [ ] 4.5 Añadir «Borrar mi cuenta» con confirmación escrita del usuario y la clave actual (agente: online-frontend-BS-dev). Criterio: cancelar no borra nada. Verificación: prueba E2E con función simulada.
- [ ] 4.6 Botón de cuenta en la cabecera y puerta de acceso a funciones online que pide entrar o crear cuenta (agente: online-frontend-BS-dev). Criterio: sin Supabase el botón indica «Online no disponible». Verificación: prueba E2E sin variables.

## 5. QA y seguridad

- [ ] 5.1 Prueba de que el juego local sigue igual sin sesión ni backend (agente: online-e2e-BS-tester-qa). Criterio: las 255 pruebas actuales siguen en verde. Verificación: suite completa.
- [ ] 5.2 Pruebas RLS con tres identidades: nadie lee el correo técnico, nadie edita perfiles ajenos ni el apodo, anónimo sin acceso (agente: online-seguridad-BS-tester-qa). Criterio: todas las intrusiones fallan. Verificación: pruebas SQL en la CI.
- [ ] 5.3 Pruebas de abuso: fuerza bruta contra un usuario, enumeración de usuarios (comparar respuestas) y registro directo con la clave anónima (agente: online-seguridad-BS-tester-qa). Criterio: bloqueo con espera creciente, respuestas idénticas y registro directo rechazado. Verificación: pruebas de integración en QA con informe.
- [ ] 5.4 Revisar que Sentry y los registros no contengan clave, token de Turnstile, correo técnico ni IP en claro (agente: online-seguridad-BS-tester-qa). Criterio: solo id interno. Verificación: prueba unitaria con eventos sintéticos y revisión en QA.
- [ ] 5.5 Prueba de extremo a extremo del flujo registro → perfil → cambiar clave → cerrar sesión → entrar → borrar cuenta en QA (agente: online-e2e-BS-tester-qa). Criterio: flujo completo sin errores y con datos eliminados. Verificación: ejecución documentada con evidencia.
