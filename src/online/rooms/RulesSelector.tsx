import { sala } from '../artefactos/textos';
import type { room_rules } from './types';

export interface rules_selector_props {
  value: room_rules;
  on_change: (rules: room_rules) => void;
  /** Prefijo de los `data-testid` (`lobby` o `challenge`). */
  testid_prefix: string;
  legend?: string;
  disabled?: boolean;
}

const options: Array<{ id: room_rules; nombre: string; ayuda: string }> = [
  { id: 'clasica', nombre: sala.regla.clasica, ayuda: sala.regla.clasica_ayuda },
  { id: 'artefactos', nombre: sala.regla.artefactos, ayuda: sala.regla.artefactos_ayuda },
];

/** Selector «Clásica / Artefactos» (por defecto Clásica). Radios nativos: teclado y lector de pantalla sin trabajo extra. */
export default function RulesSelector({ value, on_change, testid_prefix, legend = sala.regla.grupo, disabled = false }: rules_selector_props) {
  return (
    <fieldset data-testid={`${testid_prefix}-rules`} data-value={value} disabled={disabled} className="min-w-0 space-y-2">
      <legend className="text-xs uppercase tracking-widest text-radar-400">{legend}</legend>
      {options.map((o) => (
        <label
          key={o.id}
          className={`flex min-h-11 cursor-pointer items-start gap-2 rounded border p-2 text-sm ${value === o.id ? 'border-amber-400 text-radar-200' : 'border-radar-600 text-radar-300'}`}
        >
          <input
            type="radio"
            name={`${testid_prefix}-rules`}
            data-testid={`${testid_prefix}-rules-${o.id}`}
            className="mt-1 h-5 w-5 shrink-0"
            checked={value === o.id}
            onChange={() => on_change(o.id)}
          />
          <span className="min-w-0">
            <b className="block">{o.nombre}</b>
            <span className="block text-xs text-radar-400">{o.ayuda}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
