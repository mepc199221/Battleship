import { useState } from 'react';
import { share_clip } from './share';

/** Botón «🎬 Compartir clip»: comparte el MP4 con el mensaje del reto, o lo descarga y explica cómo adjuntarlo en WhatsApp. */
export default function ClipShare({ message, testid_prefix }: { message: string; testid_prefix: string }) {
  const [status, set_status] = useState<'idle' | 'busy' | 'shared' | 'downloaded' | 'failed'>('idle');
  return (
    <div className="space-y-1">
      <button
        type="button"
        data-testid={`${testid_prefix}-clip`}
        className="btn w-full"
        disabled={status === 'busy'}
        onClick={() => {
          set_status('busy');
          void share_clip(message).then((r) => set_status(r === 'cancelled' ? 'idle' : r));
        }}
      >
        🎬 Compartir clip
      </button>
      {status === 'downloaded' && (
        <p data-testid={`${testid_prefix}-clip-status`} role="status" className="text-xs text-radar-400">
          Clip descargado: adjúntalo en WhatsApp y pega el mensaje del reto.
        </p>
      )}
      {status === 'failed' && (
        <p data-testid={`${testid_prefix}-clip-status`} role="status" className="text-xs text-amber-400">
          No se pudo compartir el clip. Pruebe de nuevo o descárguelo desde la portada.
        </p>
      )}
    </div>
  );
}
