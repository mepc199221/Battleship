import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { C, FUENTE_DISPLAY, glow } from './estilo';

/** Fondo de radar: anillos concéntricos, retícula y un barrido giratorio. */
export const FondoRadar = ({ t, intensidad = 1 }: { t: number; intensidad?: number }) => (
  <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% 45%, #0b2a1a 0%, ${C.fondo} 70%)` }}>
    <AbsoluteFill style={{ opacity: 0.5 * intensidad }}>
      <svg width="1280" height="720" viewBox="0 0 1280 720">
        {[120, 220, 320, 430, 560].map((r) => (
          <circle key={r} cx="640" cy="360" r={r} fill="none" stroke={C.radar_oscuro} strokeWidth="2" />
        ))}
        <line x1="0" y1="360" x2="1280" y2="360" stroke={C.radar_oscuro} strokeWidth="1.5" />
        <line x1="640" y1="0" x2="640" y2="720" stroke={C.radar_oscuro} strokeWidth="1.5" />
      </svg>
    </AbsoluteFill>
    <AbsoluteFill
      style={{
        opacity: 0.55 * intensidad,
        background: `conic-gradient(from ${t * 120}deg at 50% 50%, ${C.radar}00 0deg, ${C.radar}00 300deg, ${C.radar}55 358deg, ${C.radar}00 360deg)`,
        WebkitMaskImage: 'radial-gradient(circle at 50% 50%, #000 0%, #000 47%, transparent 62%)',
      }}
    />
    <AbsoluteFill style={{ background: 'repeating-linear-gradient(0deg, rgba(0,0,0,0.1) 0px, rgba(0,0,0,0.1) 1px, transparent 1px, transparent 3px)' }} />
  </AbsoluteFill>
);

/** Presentación (3 s): logo, título letra a letra y lema, con el golpe de sonido a los 0,25 s. */
export const Intro = () => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = frame / fps;
  const logo = spring({ frame: frame - 6, fps, config: { damping: 10, stiffness: 120 } });
  const golpe = interpolate(t, [0.25, 0.7], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const titulo = 'BATALLA NAVAL';
  const lema = interpolate(t, [1.55, 2.0], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const sale = interpolate(frame, [durationInFrames - 6, durationInFrames], [0, 1], { extrapolateLeft: 'clamp' });
  return (
    <AbsoluteFill>
      <FondoRadar t={t} />
      <AbsoluteFill style={{ background: C.radar_claro, opacity: golpe * 0.55 }} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', transform: `scale(${1 + 0.06 * golpe})` }}>
        <Img src={staticFile('generado/favicon.svg')} style={{ width: 190, height: 190, marginBottom: 6, transform: `scale(${Math.max(0, logo)}) rotate(${(1 - Math.min(1, logo)) * -90}deg)`, filter: `drop-shadow(0 0 28px ${C.radar})` }} />
        <div style={{ display: 'flex', fontFamily: FUENTE_DISPLAY, fontStretch: 'condensed', fontWeight: 900, fontSize: 150, letterSpacing: '0.04em', color: C.radar_claro, textShadow: glow(C.radar, 1.2), height: 170 }}>
          {[...titulo].map((ch, i) => {
            const e = spring({ frame: frame - 14 - i * 2, fps, config: { damping: 13, stiffness: 150 } });
            return (
              <span key={i} style={{ display: 'inline-block', whiteSpace: 'pre', opacity: Math.min(1, e * 1.6), transform: `translateY(${(1 - e) * 70}px) scale(${0.6 + 0.4 * e})` }}>
                {ch}
              </span>
            );
          })}
        </div>
        <div style={{ marginTop: 14, fontFamily: FUENTE_DISPLAY, fontStretch: 'condensed', fontWeight: 600, fontSize: 52, letterSpacing: '0.05em', color: C.ambar, opacity: lema, transform: `translateY(${(1 - lema) * 16}px)`, textShadow: `0 0 16px ${C.ambar}66` }}>
          Centro de mando: usted da las órdenes.
        </div>
      </AbsoluteFill>
      <AbsoluteFill style={{ background: C.radar_claro, opacity: sale * 0.6 }} />
    </AbsoluteFill>
  );
};
