import { useEffect, useState } from 'react';
import { useTOpcional } from '../../i18n/contexto';
import { evento_sesion_caducada } from './renovar';

/** `true` desde que la sesión caduca sin remedio (el servidor rechazó la renovación) hasta que se desmonta la pantalla. */
export function use_sesion_caducada(): boolean {
  const [caducada, set_caducada] = useState(false);
  useEffect(() => {
    const alcaducar = () => set_caducada(true);
    window.addEventListener(evento_sesion_caducada, alcaducar);
    return () => window.removeEventListener(evento_sesion_caducada, alcaducar);
  }, []);
  return caducada;
}

/** Aviso accesible «Tu sesión caducó…» con botón para iniciar sesión (si se da `on_login`). Nunca se sustituye por ceros. */
export default function AvisoSesionCaducada({ on_login }: { on_login?: () => void }) {
  const t = useTOpcional();
  return (
    <div data-testid="aviso-sesion-caducada" role="alert" className="rounded border-2 border-amber-400 bg-amber-400/10 p-2 text-xs text-amber-300">
      <p className="font-bold">{t ? t('sesion.caducada.aviso') : 'Tu sesión caducó. Inicia sesión para continuar'}</p>
      {on_login && (
        <button type="button" data-testid="aviso-sesion-caducada-login" className="btn btn-primary mt-2 min-h-11 w-full" onClick={on_login}>
          {t ? t('sesion.caducada.boton') : 'Iniciar sesión'}
        </button>
      )}
    </div>
  );
}
