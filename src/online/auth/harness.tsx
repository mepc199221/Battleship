/**
 * Arnés de desarrollo del módulo de acceso: se abre en `/online_auth_harness.html` (servidor de Vite).
 * No forma parte de la compilación de producción ni toca `App.tsx`. Usa el doble de la API.
 * Parámetros: `?latencia=ms` · `?reset=1` borra la sesión y las cuentas simuladas.
 */
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/share-tech-mono/400.css';
import '../../index.css';
import { AccountButton, AuthGate, AuthProvider, LoginPage, ProfilePage, mock_auth_api, use_session } from './index';

const params = new URLSearchParams(window.location.search);
if (params.get('reset') === '1') {
  window.localStorage.removeItem('ba_online_session');
  window.localStorage.removeItem('ba_mock_auth_db');
}
const mock = new mock_auth_api({ latency_ms: Number(params.get('latencia') ?? 150), persist_key: 'ba_mock_auth_db' });
(window as unknown as { __mock_auth__: mock_auth_api }).__mock_auth__ = mock;

function Demo() {
  const session = use_session();
  const [view, set_view] = useState<'juego' | 'cuenta'>('juego');
  return (
    <main className="mx-auto max-w-md space-y-4 p-3">
      <header className="flex items-center justify-between">
        <h1 className="text-lg uppercase tracking-widest">Batalla Naval</h1>
        <AccountButton on_click={() => set_view('cuenta')} />
      </header>
      <p data-testid="harness-estado" data-status={session.status}>
        Estado: {session.status}
      </p>
      <button type="button" data-testid="harness-jugar-local" className="btn w-full">
        Jugar contra la computadora (local)
      </button>
      {view === 'cuenta' && (
        <AuthGate on_cancel={() => set_view('juego')}>
          <ProfilePage on_close={() => set_view('juego')} />
        </AuthGate>
      )}
      {view === 'juego' && session.status === 'anonimo' && params.get('directo') === '1' && <LoginPage />}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider transport={mock}>
      <Demo />
    </AuthProvider>
  </StrictMode>,
);
