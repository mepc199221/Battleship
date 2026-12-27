import { useState } from 'react';
import ClipShare from '../ClipShare';
import { room_link } from './room_client';
import { can_native_share, mensaje_reto, native_share, whatsapp_url } from '../share';

/** Enlace compartible de una sala con botón de copiar (con aviso si el portapapeles no está disponible). */
export default function ShareLink({ code, testid_prefix }: { code: string; testid_prefix: string }) {
  const link = room_link(code);
  const [status, set_status] = useState<'idle' | 'copied' | 'failed'>('idle');
  const message = mensaje_reto(link);

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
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
      <a
        data-testid={`${testid_prefix}-whatsapp`}
        href={whatsapp_url(message)}
        target="_blank"
        rel="noopener noreferrer"
        className="btn block w-full text-center"
      >
        Retar por WhatsApp
      </a>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" data-testid={`${testid_prefix}-copy`} className="btn" onClick={() => void copy(link)}>
          Copiar enlace
        </button>
        <button type="button" data-testid={`${testid_prefix}-copy-message`} className="btn" onClick={() => void copy(message)}>
          Copiar mensaje
        </button>
      </div>
      {can_native_share() && (
        <button type="button" data-testid={`${testid_prefix}-share`} className="btn w-full" onClick={() => void native_share(message, link)}>
          Compartir…
        </button>
      )}
      <ClipShare message={message} testid_prefix={testid_prefix} />
      <p data-testid={`${testid_prefix}-message-preview`} className="whitespace-pre-line rounded border border-radar-600/60 bg-radar-950/60 px-2 py-1.5 text-xs text-radar-400">
        {message}
      </p>
      {status === 'copied' && (
        <p data-testid={`${testid_prefix}-copy-status`} role="status" className="text-xs text-radar-400">
          Enlace copiado: pégalo en el chat de tu rival.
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
