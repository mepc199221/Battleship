import { AbsoluteFill, Easing, interpolate, spring, useVideoConfig } from 'remotion';
import { C, FUENTE_DISPLAY, FUENTE_MONO, glow } from './estilo';
import type { Plan, Senal } from './tipos';

/** Viñeta, líneas de barrido y esquinas de visor: da el aire de pantalla de radar al metraje. */
export const Hud = ({ plan, t }: { plan: Plan; t: number }) => {
  const seg = plan.segmentos.find((s) => t >= s.out_ini && t < s.out_fin);
  const aparece = seg ? interpolate(t - seg.out_ini, [0, 0.25], [0, 1], { extrapolateRight: 'clamp' }) : 1;
  const esquina = (style: React.CSSProperties) => <div style={{ position: 'absolute', width: 44, height: 44, borderColor: C.radar, borderStyle: 'solid', borderWidth: 0, opacity: 0.85 * aparece, filter: `drop-shadow(0 0 6px ${C.radar})`, ...style }} />;
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse at center, rgba(0,0,0,0) 62%, rgba(0,0,0,0.5) 100%)' }} />
      <AbsoluteFill style={{ background: 'repeating-linear-gradient(0deg, rgba(0,0,0,0.07) 0px, rgba(0,0,0,0.07) 1px, transparent 1px, transparent 3px)' }} />
      {esquina({ left: 10, top: 10, borderLeftWidth: 4, borderTopWidth: 4 })}
      {esquina({ right: 10, top: 10, borderRightWidth: 4, borderTopWidth: 4 })}
      {esquina({ left: 10, bottom: 18, borderLeftWidth: 4, borderBottomWidth: 4 })}
      {esquina({ right: 10, bottom: 18, borderRightWidth: 4, borderBottomWidth: 4 })}
      {seg?.etiqueta && (
        <div
          style={{
            position: 'absolute',
            right: 34,
            top: 28,
            padding: '8px 18px',
            border: `3px solid ${C.ambar}`,
            borderRadius: 8,
            background: C.panel,
            color: C.ambar,
            fontFamily: FUENTE_DISPLAY,
            fontStretch: 'condensed',
            fontWeight: 800,
            fontSize: 32,
            letterSpacing: '0.08em',
            transform: `scale(${spring({ frame: Math.round((t - seg.out_ini) * 30), fps: 30, config: { damping: 12 } })})`,
            transformOrigin: 'right top',
            boxShadow: glow(C.ambar, 0.4),
          }}
        >
          {seg.etiqueta}
        </div>
      )}
    </AbsoluteFill>
  );
};

/** Rótulo grande del paso («1  ELIGE AL ENEMIGO») que entra desde la izquierda y sale al poco tiempo. */
export const Pasos = ({ pasos, t }: { pasos: Plan['pasos']; t: number }) => {
  const p = pasos.find((x) => t >= x.ini && t < x.fin);
  if (!p) return null;
  const dt = t - p.ini;
  const entra = spring({ frame: Math.round(dt * 30), fps: 30, config: { damping: 14, stiffness: 130 } });
  const sale = interpolate(t, [p.fin - 0.35, p.fin], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.in(Easing.cubic) });
  return (
    <div
      data-paso={p.num}
      style={{
        position: 'absolute',
        left: 34,
        top: 30,
        display: 'flex',
        alignItems: 'center',
        gap: 18,
        padding: '10px 30px 10px 12px',
        border: `3px solid ${C.ambar}`,
        borderRadius: 14,
        background: C.panel,
        boxShadow: `${glow(C.ambar, 0.5)}, 0 8px 30px rgba(0,0,0,0.6)`,
        transform: `translateX(${(1 - entra) * -520 - sale * 520}px)`,
        opacity: 1 - sale * 0.4,
      }}
    >
      <div style={{ width: 68, height: 68, borderRadius: '50%', background: C.ambar, color: C.fondo, display: 'grid', placeItems: 'center', fontFamily: FUENTE_DISPLAY, fontStretch: 'condensed', fontWeight: 900, fontSize: 52 }}>{p.num}</div>
      <div style={{ fontFamily: FUENTE_DISPLAY, fontStretch: 'condensed', fontWeight: 800, fontSize: 52, letterSpacing: '0.04em', textTransform: 'uppercase', color: C.radar_claro, textShadow: `0 0 18px ${C.radar}88` }}>{p.titulo}</div>
    </div>
  );
};

const ANCHO_CAR = 15; // ancho aproximado por carácter de las etiquetas (px)

/** Círculos/recuadros ámbar animados con una flecha y una etiqueta sobre el control o la casilla relevante. */
export const Senales = ({ senales, t }: { senales: Senal[]; t: number }) => {
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {senales
        .filter((s) => t >= s.ini && t <= s.fin)
        .map((s, i) => {
          const dt = t - s.ini;
          const entra = spring({ frame: Math.round(dt * 30), fps: 30, config: { damping: 11, stiffness: 160 } });
          const sale = interpolate(t, [s.fin - 0.25, s.fin], [1, 0], { extrapolateLeft: 'clamp' });
          const pulso = 1 + 0.07 * Math.sin(dt * 9);
          const { x, y, width: w, height: h } = s.caja;
          const cx = x + w / 2;
          const cy = y + h / 2;
          const rect = w > h * 2.2;
          const ancho = rect ? w + 26 : Math.max(w, h) + 34;
          const alto = rect ? h + 18 : ancho;
          const onda = (dt * 1.3) % 1;
          const etiqueta = s.etiqueta;
          const eancho = etiqueta ? etiqueta.length * ANCHO_CAR + 36 : 0;
          const sep = 16;
          let lx = cx;
          let ly = cy;
          let flecha = '▼';
          let tr = 'translate(-50%, -100%)';
          if (s.lado === 'arriba') {
            ly = cy - alto / 2 - sep;
          } else if (s.lado === 'abajo') {
            ly = cy + alto / 2 + sep;
            flecha = '▲';
            tr = 'translate(-50%, 0)';
          } else if (s.lado === 'izquierda') {
            lx = cx - ancho / 2 - sep;
            flecha = '▶';
            tr = 'translate(-100%, -50%)';
          } else {
            lx = cx + ancho / 2 + sep;
            flecha = '◀';
            tr = 'translate(0, -50%)';
          }
          // la etiqueta no debe salirse del cuadro
          if (s.lado === 'arriba' || s.lado === 'abajo') lx = Math.min(1280 - eancho / 2 - 14, Math.max(eancho / 2 + 14, lx));
          return (
            <div key={i} style={{ position: 'absolute', inset: 0, opacity: sale }}>
              <div
                style={{
                  position: 'absolute',
                  left: cx - ancho / 2,
                  top: cy - alto / 2,
                  width: ancho,
                  height: alto,
                  borderRadius: rect ? 12 : '50%',
                  border: `5px solid ${C.ambar}`,
                  boxShadow: `${glow(C.ambar, 0.6)}, inset 0 0 16px ${C.ambar}55`,
                  transform: `scale(${(2.4 - 1.4 * entra) * pulso})`,
                  opacity: Math.min(1, entra * 1.5),
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  left: cx - ancho / 2,
                  top: cy - alto / 2,
                  width: ancho,
                  height: alto,
                  borderRadius: rect ? 12 : '50%',
                  border: `3px solid ${C.ambar}`,
                  transform: `scale(${1 + onda * 0.9})`,
                  opacity: (1 - onda) * 0.7,
                }}
              />
              {etiqueta && (
                <div style={{ position: 'absolute', left: lx, top: ly, transform: `${tr} scale(${entra})`, display: 'flex', flexDirection: s.lado === 'izquierda' ? 'row' : s.lado === 'derecha' ? 'row-reverse' : s.lado === 'abajo' ? 'column' : 'column-reverse', alignItems: 'center', gap: 2, whiteSpace: 'nowrap' }}>
                  <div style={{ color: C.ambar, fontSize: 30, lineHeight: 1, textShadow: `0 0 10px ${C.ambar}` }}>{flecha}</div>
                  <div style={{ padding: '6px 16px', borderRadius: 8, background: C.ambar, color: C.fondo, fontFamily: FUENTE_DISPLAY, fontStretch: 'condensed', fontWeight: 800, fontSize: 32, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{etiqueta}</div>
                </div>
              )}
            </div>
          );
        })}
    </AbsoluteFill>
  );
};

/** Subtítulos con estilo: píldora oscura con borde radar, entra con un pequeño ascenso. */
export const Subtitulos = ({ cues, t }: { cues: Plan['subtitulos']; t: number }) => {
  const c = cues.find((x) => t >= x.ini && t < x.fin + 0.05);
  if (!c) return null;
  const a = interpolate(t, [c.ini, c.ini + 0.14, c.fin - 0.1, c.fin], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, bottom: 34, display: 'flex', justifyContent: 'center', opacity: a, transform: `translateY(${(1 - a) * 14}px)` }}>
      <div
        data-subtitulo
        style={{
          maxWidth: 1120,
          padding: '12px 30px',
          borderRadius: 12,
          border: `2px solid ${C.radar}99`,
          background: 'rgba(3,10,7,0.86)',
          color: '#eafff1',
          fontFamily: FUENTE_DISPLAY,
          fontStretch: 'condensed',
          fontWeight: 600,
          fontSize: 40,
          lineHeight: 1.2,
          textAlign: 'center',
          letterSpacing: '0.02em',
          textShadow: '0 2px 8px #000',
          boxShadow: `0 6px 28px rgba(0,0,0,0.65), 0 0 18px ${C.radar}33`,
        }}
      >
        {c.texto}
      </div>
    </div>
  );
};

/** Barra de progreso inferior con una muesca por cada paso. */
export const Progreso = ({ plan, t }: { plan: Plan; t: number }) => {
  const { width } = useVideoConfig();
  const k = Math.min(1, t / plan.duracion);
  return (
    <div style={{ position: 'absolute', left: 0, bottom: 0, width, height: 10, background: 'rgba(255,255,255,0.1)' }}>
      <div style={{ width: `${k * 100}%`, height: '100%', background: `linear-gradient(90deg, ${C.verde}, ${C.radar_claro} 70%, ${C.ambar})`, boxShadow: `0 0 12px ${C.radar}` }} />
      {plan.pasos.map((p) => (
        <div key={p.num} style={{ position: 'absolute', left: `${(p.ini / plan.duracion) * 100}%`, top: -22, transform: 'translateX(-50%)', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <div style={{ width: 26, height: 26, borderRadius: '50%', background: t >= p.ini ? C.ambar : C.radar_oscuro, color: C.fondo, fontFamily: FUENTE_MONO, fontWeight: 700, fontSize: 18, display: 'grid', placeItems: 'center' }}>{p.num}</div>
        </div>
      ))}
    </div>
  );
};
