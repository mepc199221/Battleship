## 1. Configuración y prototipo

- [ ] 1.1 Documentar en `docs/online/SETUP.md` la creación del ID de cliente OAuth de Google para QA y producción, con orígenes y redirecciones, y activar el proveedor y la vinculación manual en Supabase (agente: online-backend-BS-dev). Criterio: los pasos reproducen el vínculo en QA. Verificación: vinculación real en el despliegue de QA. Requiere cuenta de Google Cloud del dueño.
- [ ] 1.2 Prototipo `scripts/prototipo_gmail.mjs`: con el alta pública desactivada, comprobar qué ocurre al entrar con un Gmail no vinculado (agente: online-backend-BS-dev). Criterio: se documenta si Supabase rechaza o crea la cuenta y se elige la contención del diseño. Verificación: resultado real escrito en `docs/online/SETUP.md`.

## 2. Servidor

- [ ] 2.1 Crear `POST /api/auth/set-password` que exige acceso con Google en los últimos 10 minutos, aplica las reglas de clave y los límites y cierra las demás sesiones (agente: online-backend-BS-dev). Criterio: rechaza sesiones de usuario y clave y accesos de más de 10 minutos. Verificación: pruebas unitarias con JWT simulados (`amr` oauth y password).
- [ ] 2.2 Contención de cuentas de Google sin perfil: si el retorno crea un usuario sin perfil, se bloquea el acceso y se borra esa cuenta vacía (agente: online-backend-BS-dev). Criterio: nunca queda una cuenta sin usuario. Verificación: prueba de integración según el resultado de 1.2.

## 3. Cliente

- [ ] 3.1 Botón «Vincular Gmail» y «Desvincular Gmail» en `ProfilePage` con el Gmail enmascarado y el aviso mientras no esté vinculado (agente: online-frontend-BS-dev). Criterio: el aviso aparece y desaparece según el estado. Verificación: prueba E2E con doble de auth.
- [ ] 3.2 Botón «Entrar con Google» en `LoginPage` y pantalla «Gmail no vinculado» con el camino a vincular (agente: online-frontend-BS-dev). Criterio: nunca se crea cuenta. Verificación: prueba E2E con doble de auth.
- [ ] 3.3 Pantalla «Establecer nueva clave» tras entrar con Google, con las reglas y el medidor de clave (agente: online-frontend-BS-dev). Criterio: refleja los rechazos de `set-password`. Verificación: prueba E2E.

## 4. QA y seguridad

- [ ] 4.1 Pruebas de que el Gmail no llega a `profiles`, a la vista pública, a Sentry ni a los registros (agente: online-seguridad-BS-tester-qa). Criterio: solo vive en la identidad de Supabase. Verificación: pruebas SQL y unitarias.
- [ ] 4.2 Prueba de extremo a extremo: vincular, salir, entrar con Google, establecer nueva clave, entrar con usuario y clave nueva y desvincular en QA (agente: online-e2e-BS-tester-qa). Criterio: mismo usuario interno en todo el flujo, sin cuentas duplicadas. Verificación: ejecución documentada con evidencia.
