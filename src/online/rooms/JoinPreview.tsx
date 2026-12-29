import { sala } from '../artefactos/textos';
import type { room_rules } from './types';

export interface join_preview_props {
  code: string;
  rules: room_rules;
  busy?: boolean;
  on_confirm: () => void;
  on_cancel: () => void;
  testid_prefix?: string;
}

/** La regla de la sala, a la vista antes de unirse (solo se muestra para salas «artefactos»; las clásicas entran directamente). */
export default function JoinPreview({ code, rules, busy = false, on_confirm, on_cancel, testid_prefix = 'join' }: join_preview_props) {
  return (
    <section data-testid={`${testid_prefix}-preview`} data-rules={rules} aria-labelledby={`${testid_prefix}-preview-titulo`} className="panel mx-auto w-full max-w-lg min-w-0 space-y-3 p-4 text-sm">
      <h2 id={`${testid_prefix}-preview-titulo`} className="text-sm font-bold uppercase tracking-widest text-radar-300">
        {sala.unirse.titulo}
      </h2>
      <p className="text-radar-300">
        Sala <b className="tracking-widest text-amber-400">{code}</b>
      </p>
      <p data-testid={`${testid_prefix}-preview-regla`} className="rounded border border-amber-400 px-3 py-2 text-amber-300">
        <b>{sala.regla.etiqueta(rules)}.</b> {sala.regla.detalle(rules)}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" data-testid={`${testid_prefix}-preview-confirmar`} className="btn min-h-11 flex-1" disabled={busy} onClick={on_confirm}>
          {busy ? 'Entrando…' : sala.unirse.confirmar}
        </button>
        <button type="button" data-testid={`${testid_prefix}-preview-cancelar`} className="btn min-h-11" disabled={busy} onClick={on_cancel}>
          {sala.unirse.cancelar}
        </button>
      </div>
    </section>
  );
}
