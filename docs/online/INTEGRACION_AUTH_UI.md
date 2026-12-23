# Integración de la interfaz de acceso (`src/online/auth/`)

Todo se importa de `src/online/auth` (`index.ts`). No requiere Supabase ni toca el juego local.

```tsx
import { AuthProvider, AccountButton, AuthGate, ProfilePage } from './online/auth';
// En main.tsx/App: <AuthProvider> envuelve la app (transporte real por defecto).
// Cabecera: <AccountButton online_available={Boolean(import.meta.env.VITE_API_BASE_URL)} on_click={...} />
// Pantalla online: <AuthGate><ProfilePage /></AuthGate>
```

- Sin backend/desarrollo: `<AuthProvider transport={new mock_auth_api()}>`.
- `use_session()` expone `status` (`cargando|anonimo|listo`), `profile`, `sign_in`, `sign_up`, `sign_out`, etc. El token se guarda con `set_access_token` de `src/online/http.ts` y en `localStorage` (`ba_online_session`).
- Arnés de pruebas: `/online_auth_harness.html` (solo servidor de Vite; no entra en `vite build`). E2E: `tests/e2e/online_auth.spec.ts`.

## Pendientes de contrato (el backend debe confirmarlos)
1. `GET /api/profile` → `{ usuario, friend_code, general_seed }` (no está en CONTRATOS.md; hoy el perfil se leería con Supabase directo). Si falla, la UI muestra datos mínimos y un aviso.
2. `POST /api/profile/general` `{ general_seed }` → perfil actualizado (el contrato dice que `update` de `general_seed` es por RLS; si se hace directo con Supabase, cambiar solo `save_general_seed` en `auth_service.ts`).
3. `src/online/http.ts` descarta `reintentar_en` del cuerpo 429: la UI lo toma de `rate_limit_error.retry_in` (doble) o de un número seguido de «s» en el mensaje. Conviene que `api_error` conserve `reintentar_en`.
4. Códigos de error asumidos: `credenciales_invalidas`, `usuario_en_uso`, `antibot_invalido`, `clave_actual_incorrecta`, `usuario_invalido`, `clave_invalida`.
5. Turnstile: `AuthProvider` acepta la prop `turnstile_token` (hoy `'pendiente'`); falta montar el widget con `VITE_TURNSTILE_SITE_KEY`.
