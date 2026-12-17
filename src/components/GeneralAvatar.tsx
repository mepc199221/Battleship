import { general_profile, type general_profile as perfil } from '../services/general_avatar';

interface general_avatar_props {
  /** Nombre que da la semilla (país, p. ej. `name_en`, o el nombre de un jugador). */
  seed: string;
  level: 1 | 2 | 3;
  /** Texto accesible, p. ej. "General de Brasil". */
  label: string;
  size?: number;
  testid?: string;
}

const gold = '#d4a017';
const dark = '#17120d';

function Hat({ p, uniform }: { p: perfil; uniform: string }) {
  switch (p.hat) {
    case 'kepi':
      return (
        <g>
          <path d="M31 31 Q50 12 69 31 L69 35 H31 Z" fill={uniform} />
          <rect x="31" y="32" width="38" height="3.2" fill={gold} />
          <path d="M29 36 Q50 45 71 36 L68.5 39.5 Q50 47 31.5 39.5 Z" fill={dark} />
          <circle cx="50" cy="25" r="3.2" fill={gold} />
        </g>
      );
    case 'beret':
      return (
        <g>
          <path d="M29 33 Q31 13 55 16 Q73 19 69 33 Q50 27 29 33 Z" fill={uniform} />
          <circle cx="54" cy="15" r="2" fill={dark} />
          <circle cx="40" cy="27" r="2.4" fill={gold} />
        </g>
      );
    case 'helmet':
      return (
        <g>
          <path d="M29 39 Q28 12 50 12 Q72 12 71 39 Z" fill={uniform} />
          <rect x="28" y="36" width="44" height="4" rx="1.5" fill={dark} opacity="0.7" />
          <path d="M33 39 L33 49 M67 39 L67 49" stroke={dark} strokeWidth="1.4" />
          <circle cx="50" cy="24" r="3" fill={gold} />
        </g>
      );
    case 'bicorn':
      return (
        <g>
          <path d="M20 33 Q50 2 80 33 Q50 24 20 33 Z" fill={dark} />
          <path d="M20 33 Q50 24 80 33" fill="none" stroke={gold} strokeWidth="2.2" />
          <circle cx="50" cy="22" r="2.6" fill={gold} />
        </g>
      );
    default:
      return (
        <path d="M32 36 Q30 16 50 16 Q70 16 68 36 Q60 26 50 27 Q40 26 32 36 Z" fill={p.hair} />
      );
  }
}

function FacialHair({ p }: { p: perfil }) {
  switch (p.facial_hair) {
    case 'mustache':
      return <path d="M41 50.5 Q50 46 59 50.5 Q50 53.5 41 50.5 Z" fill={p.hair} />;
    case 'beard':
      return <path d="M33.5 46 Q36 66 50 67.5 Q64 66 66.5 46 Q58 57 50 57 Q42 57 33.5 46 Z M41 50.5 Q50 46 59 50.5 Q50 53.5 41 50.5 Z" fill={p.hair} />;
    case 'goatee':
      return <path d="M45.5 53.5 Q50 65 54.5 53.5 Z" fill={p.hair} />;
    case 'sideburns':
      return <path d="M33.5 38 L36.5 38 L36.5 52 L33.5 46 Z M66.5 38 L63.5 38 L63.5 52 L66.5 46 Z" fill={p.hair} />;
    default:
      return null;
  }
}

function Eyewear({ p }: { p: perfil }) {
  if (p.eyewear === 'shades') {
    return (
      <g>
        <rect x="35.5" y="38.5" width="12" height="6.5" rx="2.5" fill={dark} />
        <rect x="52.5" y="38.5" width="12" height="6.5" rx="2.5" fill={dark} />
        <path d="M47.5 41 H52.5" stroke={dark} strokeWidth="1.4" />
      </g>
    );
  }
  if (p.eyewear === 'monocle') {
    return (
      <g fill="none" stroke={gold} strokeWidth="1.2">
        <circle cx="57" cy="42" r="5.2" />
        <path d="M61 46.5 Q66 56 63 66" />
      </g>
    );
  }
  return null;
}

/** Retrato de un general en SVG, generado a partir del nombre. */
export default function GeneralAvatar({ seed, level, label, size = 96, testid = 'general-avatar' }: general_avatar_props) {
  const p = general_profile(seed, level);
  const uniform = `hsl(${p.uniform_hue} 34% 30%)`;
  const uniform_dark = `hsl(${p.uniform_hue} 34% 22%)`;
  const background = `hsl(${p.uniform_hue} 30% 14%)`;
  const shade = 'rgba(0,0,0,0.18)';

  return (
    <svg
      role="img"
      aria-label={label}
      data-testid={testid}
      data-seed={seed}
      data-hat={p.hat}
      data-facial-hair={p.facial_hair}
      data-eyewear={p.eyewear}
      data-stars={p.stars}
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className="shrink-0 rounded-full"
    >
      <clipPath id={`recorte-${seed.replace(/\W/g, '')}`}>
        <circle cx="50" cy="50" r="49" />
      </clipPath>
      <circle cx="50" cy="50" r="49" fill={background} />
      <g clipPath={`url(#recorte-${seed.replace(/\W/g, '')})`}>
        {/* uniforme */}
        <path d="M6 102 Q10 68 50 64 Q90 68 94 102 Z" fill={uniform} />
        <path d="M50 64 Q70 66 82 74 L74 102 H62 Z M50 64 Q30 66 18 74 L26 102 H38 Z" fill={uniform_dark} opacity="0.55" />
        <path d="M39 65 L50 81 L61 65 Z" fill="#d9d4c3" />
        <path d="M48 70 h4 l1.2 11 -3.2 3.4 -3.2 -3.4 z" fill={dark} />
        {/* charreteras con estrellas */}
        <rect x="9" y="71" width="19" height="7" rx="1.5" fill={gold} transform="rotate(-14 18 74)" />
        <rect x="72" y="71" width="19" height="7" rx="1.5" fill={gold} transform="rotate(14 82 74)" />
        <text x="18.5" y="77.5" fontSize="6.2" textAnchor="middle" fill={dark} transform="rotate(-14 18 74)">
          {'★'.repeat(p.stars)}
        </text>
        <text x="81.5" y="77.5" fontSize="6.2" textAnchor="middle" fill={dark} transform="rotate(14 82 74)">
          {'★'.repeat(p.stars)}
        </text>
        {/* condecoraciones */}
        {Array.from({ length: p.medals }, (_, i) => (
          <g key={i}>
            <rect x={26 + i * 7} y="83" width="4" height="7" fill={i % 2 ? '#2563eb' : '#dc2626'} />
            <circle cx={28 + i * 7} cy="92" r="2.6" fill={gold} />
          </g>
        ))}
        {/* cuello y cabeza */}
        <rect x="43" y="54" width="14" height="14" fill={p.skin} />
        <rect x="43" y="54" width="14" height="14" fill={shade} />
        <ellipse cx="33.2" cy="44" rx="3" ry="4.6" fill={p.skin} />
        <ellipse cx="66.8" cy="44" rx="3" ry="4.6" fill={p.skin} />
        <ellipse cx="50" cy="42" rx="17" ry="20" fill={p.skin} />
        <Hat p={p} uniform={uniform} />
        {/* rostro serio */}
        <circle cx="43" cy="42" r="1.9" fill={dark} />
        <circle cx="57" cy="42" r="1.9" fill={dark} />
        <path d="M38.5 37.5 L47 38.8 M61.5 37.5 L53 38.8" stroke={p.hair} strokeWidth="1.8" strokeLinecap="round" />
        <path d="M50 43 Q48 49 51 49" fill="none" stroke="rgba(0,0,0,0.35)" strokeWidth="1.2" strokeLinecap="round" />
        <path d="M44 55.5 Q50 53.6 56 55.5" fill="none" stroke="rgba(60,20,20,0.8)" strokeWidth="1.5" strokeLinecap="round" />
        <FacialHair p={p} />
        <Eyewear p={p} />
      </g>
      <circle cx="50" cy="50" r="48.2" fill="none" stroke={gold} strokeWidth="1.6" opacity="0.85" />
    </svg>
  );
}

interface general_card_props {
  seed: string;
  level: 1 | 2 | 3;
  title: string;
  subtitle?: string;
  size?: number;
  testid?: string;
}

/** Retrato del general con su cargo y estrellas. */
export function GeneralCard({ seed, level, title, subtitle, size = 72, testid = 'general-card' }: general_card_props) {
  const p = general_profile(seed, level);
  return (
    <div data-testid={testid} className="flex items-center gap-3">
      <GeneralAvatar seed={seed} level={level} label={title} size={size} />
      <div className="min-w-0">
        <div className="truncate text-sm font-bold uppercase tracking-wider text-radar-300">{title}</div>
        <div data-testid={`${testid}-rank`} className="text-xs text-amber-400">
          {'★'.repeat(p.stars)} {p.rank_title}
        </div>
        {subtitle && <div className="text-xs text-radar-400">{subtitle}</div>}
      </div>
    </div>
  );
}
