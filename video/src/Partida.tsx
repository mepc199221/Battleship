import { useEffect, useState } from 'react';
import { AbsoluteFill, Audio, Easing, Freeze, interpolate, OffthreadVideo, Sequence, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Cierre } from './Cierre';
import { Hud, Pasos, Progreso, Subtitulos, Senales } from './Capas';
import { Intro } from './Intro';
import type { Plan, Zoom } from './tipos';

/** Carga Share Tech Mono (la fuente del juego) desde la copia local que prepara scripts/render.mjs. */
function useFuentes() {
  const [espera] = useState(() => delayRender('fuentes'));
  useEffect(() => {
    const f = new FontFace('Share Tech Mono', `url(${staticFile('generado/share-tech-mono.woff2')})`);
    f.load()
      .then((x) => document.fonts.add(x))
      .catch(() => undefined)
      .finally(() => continueRender(espera));
  }, [espera]);
}

/** Transformación de zoom suave (entrada y salida con curva cúbica) centrada en el punto de interés. */
function zoom_en(t: number, zooms: Zoom[], ancho: number, alto: number) {
  let s = 1;
  let cx = ancho / 2;
  let cy = alto / 2;
  for (const z of zooms) {
    if (t < z.ini || t > z.fin) continue;
    const e = Easing.inOut(Easing.cubic);
    const k = t < z.pico ? interpolate(t, [z.ini, z.pico], [0, 1], { easing: e }) : interpolate(t, [z.pico + 0.35, z.fin], [1, 0], { easing: e, extrapolateLeft: 'clamp' });
    const kk = Math.max(0, Math.min(1, k));
    s = 1 + (z.escala - 1) * kk;
    cx = z.cx;
    cy = z.cy;
  }
  // el punto (cx, cy) se acerca al centro sin mostrar bordes vacíos
  const tx = Math.min(0, Math.max(ancho * (1 - s), ancho / 2 - cx * s));
  const ty = Math.min(0, Math.max(alto * (1 - s), alto / 2 - cy * s));
  return { s, tx, ty };
}

export const Partida = ({ plan, audio = 'generado/mezcla.wav' }: { plan: Plan; audio?: string }) => {
  useFuentes();
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = frame / fps;
  const f = (s: number) => Math.round(s * fps);
  const z = zoom_en(t, plan.zooms, width, height);
  const en_metraje = t >= plan.intro.fin - 0.001 && t < plan.cierre.ini;
  const metraje = staticFile('generado/metraje_crudo.webm');

  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <Audio src={staticFile(audio)} />

      <Sequence from={0} durationInFrames={f(plan.intro.fin)}>
        <Intro />
      </Sequence>

      {/* Metraje del juego con zoom: las señales (círculos) viajan con la imagen */}
      <AbsoluteFill style={{ opacity: en_metraje ? 1 : 0 }}>
        <AbsoluteFill style={{ transform: `translate(${z.tx}px, ${z.ty}px) scale(${z.s})`, transformOrigin: '0 0' }}>
          {plan.segmentos.map((s) => {
            const natural = (s.out_fin - s.out_ini) - s.espera;
            const dur_nat = Math.max(1, f(natural));
            const dur_esp = f(s.out_fin) - f(s.out_ini) - dur_nat;
            return (
              <Sequence key={s.id} from={f(s.out_ini)} durationInFrames={Math.max(1, f(s.out_fin) - f(s.out_ini))}>
                <Sequence from={0} durationInFrames={dur_nat}>
                  <OffthreadVideo src={metraje} startFrom={f(s.src_ini)} playbackRate={s.vel} muted style={{ width, height }} />
                </Sequence>
                {dur_esp > 0 && (
                  <Sequence from={dur_nat} durationInFrames={dur_esp}>
                    <Freeze frame={0}>
                      <OffthreadVideo src={metraje} startFrom={Math.max(0, f(s.src_fin) - 1)} muted style={{ width, height }} />
                    </Freeze>
                  </Sequence>
                )}
              </Sequence>
            );
          })}
          <Senales senales={plan.senales} t={t} />
        </AbsoluteFill>
      </AbsoluteFill>

      {en_metraje && (
        <>
          <Hud plan={plan} t={t} />
          <Pasos pasos={plan.pasos} t={t} />
          <Subtitulos cues={plan.subtitulos} t={t} />
          <Progreso plan={plan} t={t} />
        </>
      )}

      <Sequence from={f(plan.cierre.ini)} durationInFrames={Math.max(1, f(plan.cierre.fin) - f(plan.cierre.ini))}>
        <Cierre url={plan.url} />
      </Sequence>
    </AbsoluteFill>
  );
};
