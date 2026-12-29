import type { ReactNode } from 'react';
import { use_session } from './AuthProvider';
import LoginPage from './LoginPage';
import AvisoSesionCaducada from './AvisoSesionCaducada';

/** Puerta de acceso a funciones online: con sesión muestra `children`; sin ella pide entrar o crear cuenta. */
export function AuthGate({ children, on_cancel }: { children: ReactNode; on_cancel?: () => void }) {
  const session = use_session();
  if (session.status === 'cargando') {
    return (
      <p data-testid="auth-loading" role="status" className="p-4 text-center text-sm text-radar-400">
        Comprobando sesión…
      </p>
    );
  }
  if (session.status === 'anonimo') {
    return (
      <>
        {session.sesion_caducada && <AvisoSesionCaducada />}
        <LoginPage on_cancel={on_cancel} />
      </>
    );
  }
  return <>{children}</>;
}

/** Botón de cuenta para la cabecera. Sin backend configurado indica «Online no disponible». */
export function AccountButton({ online_available = true, on_click }: { online_available?: boolean; on_click: () => void }) {
  const session = use_session();
  if (!online_available) {
    return (
      <button type="button" data-testid="account-btn" className="btn" disabled title="El modo online no está configurado">
        Online no disponible
      </button>
    );
  }
  const label = session.status === 'listo' && session.usuario ? session.usuario : session.status === 'cargando' ? '…' : 'Entrar';
  return (
    <button type="button" data-testid="account-btn" data-status={session.status} className="btn" onClick={on_click}>
      {label}
    </button>
  );
}
