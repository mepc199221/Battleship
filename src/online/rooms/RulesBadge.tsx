import { sala } from '../artefactos/textos';
import type { room_rules } from './types';

/** Regla de la sala en texto (no solo color). Las clásicas no muestran nada: su pantalla no cambia. */
export default function RulesBadge({ rules, testid = 'room-rules' }: { rules: room_rules | undefined; testid?: string }) {
  if (rules !== 'artefactos') return null;
  return (
    <span data-testid={testid} data-rules={rules} title={sala.regla.detalle(rules)} className="rounded border border-amber-400 px-2 py-0.5 text-amber-300">
      ⚙ {sala.regla.etiqueta(rules)}
    </span>
  );
}
