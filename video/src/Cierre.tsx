import { AbsoluteFill, Img, interpolate, random, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { C, FUENTE_DISPLAY, FUENTE_MONO, glow } from './estilo';
import { FondoRadar } from './Intro';

/** Fuegos artificiales: ráfagas de chispas deterministas (misma salida en cada render). */
const Chispas = ({ t }: { t: number }) => {
  const rafagas = [
    { t0: 0.1, x: 640, y: 250, color: C.ambar },
    { t0: 0.55, x: 250, y: 200, color: C.radar },
    { t0: 0.9, x: 1040, y: 220, color: C.radar_claro },
    { t0: 1.4, x: 420, y: 520, color: C.ambar },
    { t0: 1.8, x: 880, y: 540, color: C.radar },
    { t0: 2.5, x: 640, y: 180, color: C.ambar },
  ];
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {rafagas.map((r, i) => {
        const dt = t - r.t0;
        if (dt < 0 || dt > 1.6) return null;
        const k = dt / 1.6;
        return Array.from({ length: 26 }, (_, j) => {
          const ang = (j / 26) * Math.PI * 2 + random(`a${i}${j}`) * 0.3;
          const vel = 120 + random(`v${i}${j}`) * 170;
          const d = vel * (1 - Math.exp(-k * 3.2));
          return <div key={`${i}-${j}`} style={{ position: 'absolute', left: r.x + Math.cos(ang) * d, top: r.y + Math.sin(ang) * d + 120 * k * k, width: 9, height: 9, borderRadius: '50%', background: r.color, opacity: (1 - k) ** 1.5, boxShadow: `0 0 10px ${r.color}` }} />;
        });
      })}
    </AbsoluteFill>
  );
};

/** Cierre (6 s): «Ven y prueba», el reto, el botón y la dirección, con la fanfarria de victoria. */
export const Cierre = ({ url }: { url: string }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const flash = interpolate(t, [0, 0.4], [0.7, 0], { extrapolateRight: 'clamp' });
  const titulo = spring({ frame: frame - 5, fps, config: { damping: 9, stiffness: 110 } });
  const reto = spring({ frame: frame - 28, fps, config: { damping: 14, stiffness: 120 } });
  const boton = spring({ frame: frame - 62, fps, config: { damping: 11, stiffness: 140 } });
  const dir = interpolate(t, [2.6, 3.1], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const latido = 1 + 0.05 * Math.sin(t * 7);
  return (
    <AbsoluteFill>
      <FondoRadar t={t + 3} intensidad={0.8} />
      <Chispas t={t} />
      <AbsoluteFill style={{ background: C.radar_claro, opacity: flash }} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', gap: 0 }}>
        <Img src={staticFile('generado/favicon.svg')} style={{ width: 96, height: 96, marginBottom: 4, opacity: titulo, filter: `drop-shadow(0 0 18px ${C.radar})` }} />
        <div style={{ fontFamily: FUENTE_DISPLAY, fontStretch: 'condensed', fontWeight: 900, fontSize: 170, lineHeight: 1.02, textTransform: 'uppercase', letterSpacing: '0.03em', color: C.radar, textShadow: glow(C.radar, 1.4), transform: `scale(${Math.max(0, titulo)})` }}>Ven y prueba</div>
        <div style={{ fontFamily: FUENTE_DISPLAY, fontStretch: 'condensed', fontWeight: 700, fontSize: 70, letterSpacing: '0.03em', color: C.ambar, textShadow: `0 0 20px ${C.ambar}77`, opacity: reto, transform: `translateY(${(1 - reto) * 40}px)` }}>Te reto a una batalla naval</div>
        <div
          style={{
            marginTop: 28,
            padding: '16px 56px',
            borderRadius: 12,
            border: `3px solid ${C.radar}`,
            background: C.verde,
            color: C.fondo,
            fontFamily: FUENTE_DISPLAY,
            fontStretch: 'condensed',
            fontWeight: 900,
            fontSize: 50,
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            boxShadow: `0 0 ${24 + 18 * Math.sin(t * 7)}px rgba(34,197,94,0.7)`,
            transform: `scale(${Math.max(0, boton) * latido})`,
          }}
        >
          Jugar ahora
        </div>
        <div style={{ marginTop: 22, fontFamily: FUENTE_MONO, fontSize: 40, color: C.radar_claro, opacity: dir, letterSpacing: '0.04em', textShadow: `0 0 14px ${C.radar}66` }}>{url}</div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
