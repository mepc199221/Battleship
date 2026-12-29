import { useId } from 'react';
import { useTOpcional } from '../i18n/contexto';

export type variante_logo = 'arranque' | 'transicion';

interface logo_animado_props {
  /** `arranque`: pantalla de carga (barrido, pulso y trazo). `transicion`: cobertura breve entre pantallas (decorativa). */
  variante: variante_logo;
  /** Tamaño en px del logo (cuadrado). */
  tam?: number;
  /** Ocupa toda la pantalla como capa fija (arranque) en vez de ir en el flujo. */
  pantalla_completa?: boolean;
  /** Muestra el texto «Cargando…» bajo el logo (solo arranque). */
  con_texto?: boolean;
  className?: string;
}

/**
 * Logo de la aplicación (radar con buque) con efectos solo CSS/SVG. Los movimientos viven en `index.css`
 * (clases `logo-anim-*`) y se anulan con `prefers-reduced-motion` (queda un fundido simple).
 * - arranque: `role="status"` con texto accesible «Cargando…».
 * - transicion: `aria-hidden` y sin eventos de puntero (nunca bloquea clics).
 */
export default function LogoAnimado({ variante, tam = 96, pantalla_completa = false, con_texto = variante === 'arranque', className = '' }: logo_animado_props) {
  const t = useTOpcional();
  const texto = t ? t('carga.cargando') : 'Cargando…';
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const es_arranque = variante === 'arranque';

  const svg = (
    <svg className="logo-anim-svg" viewBox="0 0 64 64" width={tam} height={tam} aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={`bg${uid}`} cx="50%" cy="42%" r="65%">
          <stop offset="0" stopColor="#14532d" />
          <stop offset="1" stopColor="#030a07" />
        </radialGradient>
        <linearGradient id={`sw${uid}`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#4ade80" stopOpacity="0" />
          <stop offset="1" stopColor="#4ade80" stopOpacity="0.6" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="14" fill={`url(#bg${uid})`} />
      <circle className="logo-anim-aro" pathLength={1} cx="32" cy="32" r="25" fill="none" stroke="#22c55e" strokeWidth="2.4" />
      <circle className="logo-anim-aro logo-anim-aro-2" pathLength={1} cx="32" cy="32" r="14" fill="none" stroke="#22c55e" strokeWidth="1.4" opacity="0.55" />
      <g className="logo-anim-barrido">
        <path d="M32 32 L32 7 A25 25 0 0 1 53.65 19.5 Z" fill={`url(#sw${uid})`} />
        <path d="M32 32 V7" stroke="#86efac" strokeWidth="2" strokeLinecap="round" />
      </g>
      <g className="logo-anim-barco">
        <path d="M12 40 H52 L46.5 47.5 H17.5 Z" fill="#e2e8f0" />
        <rect x="25" y="33" width="12" height="7" rx="1" fill="#cbd5e1" />
        <rect x="29" y="28.5" width="4" height="4.5" fill="#94a3b8" />
        <rect x="19" y="35.5" width="5" height="4.5" rx="1" fill="#94a3b8" />
        <path d="M19 37 H12.5" stroke="#94a3b8" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M31 28.5 V23" stroke="#cbd5e1" strokeWidth="1.4" strokeLinecap="round" />
        <circle className="logo-anim-sol" cx="47" cy="21.5" r="3" fill="#fbbf24" />
      </g>
      <path className="logo-anim-ola" d="M8 52 Q16 49 24 52 T40 52 T56 52" fill="none" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" opacity="0.8" />
    </svg>
  );

  const clases = ['logo-anim', `logo-anim-${variante}`, pantalla_completa ? 'logo-anim-completa' : '', className].filter(Boolean).join(' ');

  if (es_arranque) {
    return (
      <div className={clases} data-testid="logo-animado" data-variante={variante} role="status">
        {svg}
        <span className={con_texto ? 'logo-anim-texto' : 'sr-only'}>{texto}</span>
      </div>
    );
  }
  return (
    <div className={clases} data-testid="logo-animado" data-variante={variante} aria-hidden="true">
      {svg}
    </div>
  );
}
