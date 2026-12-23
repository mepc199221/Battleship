## 1. Configuración de Google y Supabase Auth

- [ ] 1.1 Documentar en `docs/online/SETUP.md` la creación del ID de cliente OAuth de Google para QA y producción, con orígenes y redirecciones autorizados y la activación del proveedor en Supabase (agente: online-backend-dev). Criterio: los pasos reproducen el login en QA. Verificación: login real en el despliegue de QA.

## 2. Base de datos

- [ ] 2.1 Migración `0002_profiles.sql`: tabla `profiles` con restricciones de apodo, índice único `lower(nickname)`, `friend_code` y `general_seed` (agente: online-backend-dev). Criterio: aplica en limpio y rechaza apodos inválidos o duplicados. Verificación: pruebas SQL en `supabase/tests/profiles.sql`.
- [ ] 2.2 Trigger de alta automática de perfil con generación de `friend_code` único (agente: online-backend-dev). Criterio: cada usuario nuevo tiene perfil y código distinto. Verificación: prueba SQL que crea 200 usuarios sin colisión.
- [ ] 2.3 Políticas RLS y vista `public_profiles` sin datos de contacto (agente: online-backend-dev). Criterio: lectura para autenticados, edición solo propia, sin insert/delete de cliente. Verificación: pruebas SQL con tres roles (anónimo, propietario, otro).
- [ ] 2.4 Prueba de que el borrado de un usuario elimina su perfil en cascada (agente: online-qa-seguridad). Criterio: no quedan filas huérfanas. Verificación: prueba SQL.

## 3. Función de borrado de cuenta

- [ ] 3.1 Crear `api/cuenta/borrar.ts` con el envoltorio de `online-fundacion`, que borra solo al usuario del JWT (agente: online-backend-dev). Criterio: 401 sin token y nunca acepta un id del cuerpo. Verificación: pruebas unitarias con cliente admin simulado.
- [ ] 3.2 Registrar en Sentry el borrado sin datos personales (agente: online-backend-dev). Criterio: el evento solo lleva id interno. Verificación: prueba unitaria de `beforeSend`.

## 4. Cliente

- [ ] 4.1 Crear `src/services/auth.ts` y el hook `use_session` con estados cargando, anónimo, sin apodo y listo (agente: online-frontend-dev). Criterio: recarga conserva la sesión. Verificación: pruebas unitarias con cliente simulado.
- [ ] 4.2 Crear `LoginPage` con el botón de Google, estados de carga y error, y texto de privacidad breve (agente: online-frontend-dev). Criterio: cancelar el consentimiento muestra un mensaje claro. Verificación: prueba E2E con el doble de auth.
- [ ] 4.3 Crear el paso «Elige tu apodo» con validación local y mensajes de duplicado (agente: online-frontend-dev). Criterio: refleja las reglas 3-14 y duplicado. Verificación: prueba E2E y unitaria de la validación.
- [ ] 4.4 Crear `ProfilePage` con apodo, código de amigo copiable, semilla del general con vista previa y botón «Cerrar sesión» (agente: online-frontend-dev). Criterio: cambios se guardan y se reflejan. Verificación: prueba E2E.
- [ ] 4.5 Añadir «Borrar mi cuenta» con confirmación explícita (escribir el apodo) (agente: online-frontend-dev). Criterio: cancelar no borra nada. Verificación: prueba E2E con función simulada.
- [ ] 4.6 Botón de cuenta en la cabecera y puerta de acceso a funciones online que pide sesión y apodo (agente: online-frontend-dev). Criterio: sin Supabase el botón indica «Online no disponible». Verificación: prueba E2E sin variables.

## 5. QA y seguridad

- [ ] 5.1 Prueba de que el juego local sigue igual sin sesión ni backend (agente: online-qa-e2e). Criterio: las 255 pruebas actuales siguen en verde. Verificación: suite completa.
- [ ] 5.2 Pruebas RLS con tres identidades: nadie lee el correo, nadie edita perfiles ajenos, anónimo sin acceso (agente: online-qa-seguridad). Criterio: todas las intrusiones fallan. Verificación: pruebas SQL en la CI.
- [ ] 5.3 Revisar que Sentry y los registros no contengan correo ni nombre de Google (agente: online-qa-seguridad). Criterio: solo id interno. Verificación: prueba unitaria con eventos sintéticos y revisión en QA.
- [ ] 5.4 Prueba de extremo a extremo del flujo login → apodo → perfil → cerrar sesión → borrar cuenta en QA (agente: online-qa-e2e). Criterio: flujo completo sin errores y con datos eliminados. Verificación: ejecución documentada con evidencia.
