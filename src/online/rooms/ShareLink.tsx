import { useState } from 'react';
import { room_link } from './room_client';

/** Enlace compartible de una sala con botón de copiar (con aviso si el portapapeles no está disponible). */
export default function ShareLink({ code, testid_prefix }: { code: string; testid_prefix: string }) {
  const link = room_link(code);
  const [status, set_status] = useState<'idle' | 'copied' | 'failed'>('idle');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      set_status('copied');
    } catch {
      set_status('failed');
    }
  };

  return (
    <div className="space-y-2">
      <div className="text-xs uppercase tracking-widest text-radar-400">Código de sala</div>
      <div data-testid={`${testid_prefix}-code`} className="text-3xl font-bold tracking-[0.4em] text-amber-400">
        {code}
      </div>
      <input data-testid={`${testid_prefix}-link`} readOnly value={link} aria-label="Enlace de la sala" onFocus={(e) => e.currentTarget.select()} className="w-full min-w-0 rounded border border-radar-600 bg-radar-950 px-2 py-1.5 text-xs text-radar-300" />
      <button type="button" data-testid={`${testid_prefix}-copy`} className="btn w-full" onClick={() => void copy()}>
        Copiar enlace
      </button>
      {status === 'copied' && (
        <p data-testid={`${testid_prefix}-copy-status`} role="status" className="text-xs text-radar-400">
          Enlace copiado: compártalo con su rival.
        </p>
      )}
      {status === 'failed' && (
        <p data-testid={`${testid_prefix}-copy-status`} role="status" className="text-xs text-amber-400">
          No se pudo copiar automáticamente: seleccione el enlace y cópielo a mano.
        </p>
      )}
    </div>
  );
}
