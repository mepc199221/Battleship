import { useEffect, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { password_rules, password_strength } from './validation';

export const input_class =
  'w-full rounded border border-radar-600 bg-radar-950 px-3 py-2 text-base text-radar-300 placeholder:text-radar-600 focus:border-radar-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-radar-400 disabled:opacity-50';

interface field_props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  id: string;
  label: string;
  testid: string;
  error?: string | null;
}

export function Field({ id, label, testid, error, ...rest }: field_props) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs uppercase tracking-wider text-radar-400">
        {label}
      </label>
      <input
        id={id}
        data-testid={testid}
        className={`${input_class} ${error ? 'border-alert-500' : ''}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        {...rest}
      />
      {error && (
        <p id={`${id}-error`} data-testid={`${testid}-error`} role="alert" className="text-sm text-alert-400">
          {error}
        </p>
      )}
    </div>
  );
}

export function FormError({ message, testid }: { message: string | null; testid: string }) {
  if (!message) return null;
  return (
    <p data-testid={testid} role="alert" className="rounded border border-alert-500/60 bg-alert-500/10 px-3 py-2 text-sm text-alert-400">
      {message}
    </p>
  );
}

export function FormNotice({ message, testid }: { message: string | null; testid: string }) {
  if (!message) return null;
  return (
    <p data-testid={testid} role="status" className="rounded border border-radar-500/60 bg-radar-700/30 px-3 py-2 text-sm text-radar-300">
      {message}
    </p>
  );
}

/** Medidor de reglas de la clave (registro y cambio de clave). */
export function PasswordMeter({ clave, usuario, testid }: { clave: string; usuario: string; testid: string }) {
  const rules = password_rules(clave, usuario);
  const strength = password_strength(clave, usuario);
  return (
    <div data-testid={testid} data-strength={strength} className="space-y-1">
      <div className="flex gap-1" aria-hidden="true">
        {[1, 2, 3].map((n) => (
          <span key={n} className={`h-1.5 flex-1 rounded ${strength >= n && clave ? 'bg-radar-400' : 'bg-radar-700'}`} />
        ))}
      </div>
      <ul className="space-y-0.5 text-xs">
        {rules.map((r) => (
          <li key={r.id} data-testid={`${testid}-${r.id}`} data-ok={r.ok} className={r.ok ? 'text-radar-400' : 'text-radar-300/60'}>
            {r.ok ? '✓' : '○'} {r.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Cuenta regresiva en segundos; llega a 0 y se detiene. */
export function use_countdown(initial: number | null): [number, (seconds: number) => void] {
  const [left, set_left] = useState(initial ?? 0);
  useEffect(() => {
    if (left <= 0) return;
    const timer = window.setTimeout(() => set_left((n) => n - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [left]);
  return [left, set_left];
}

export function Spinner({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden="true" className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-radar-300 border-t-transparent" />
      {children}
    </span>
  );
}
