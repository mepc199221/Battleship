import { useEffect, useState } from 'react';
import { AbsoluteFill, Audio, Easing, Freeze, Img, interpolate, OffthreadVideo, random, Sequence, spring, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { C, FUENTE_DISPLAY, FUENTE_MONO, glow } from './estilo';
import { FondoRadar } from './Intro';
import type { Caja } from './tipos';

export interface PlanV {
  fps: number;
  ancho: number;
  alto: number;
  url: string;
  duracion: number;
  frames: number;
  hook: { ini: number; fin: number };
  segmentos: { id: string; src_ini: number; src_fin: number; vel: number; out_ini: number; out_fin: number; espera: number; rotulo: { num: number; texto: string }; etiqueta: string | null }[];
  subtitulos: { ini: number; fin: number; texto: string }[];
  senales: { ini: number; fin: number; caja: Caja }[];
  camara: { t: number; cx: number; cy: number; escala: number }[];
  cierre: { ini: number; fin: number };
}

// Zona segura de WhatsApp: 150 px arriba y 250 px abajo sin texto importante.
const PANEL = { x: 0, y: 340, w: 1080, h: 1150 };
export const SUB_BOTTOM = 270;

export function useFuentes() {
  const [espera] = useState(() => delayRender('fuentes'));
  useEffect(() => {
    new FontFace('Share Tech Mono', `url(${staticFile('generado/share-tech-mono.woff2')})`)
      .load()
      .then((x) => document.fonts.add(x))
      .catch(() => undefined)
      .finally(() => continueRender(espera));
  }, [espera]);
}

function camara_en(t: number, k: PlanV['camara']) {
  let a = k[0];
  let b = k[0];
  for (let i = 0; i < k.length; i++) {
    if (t >= k[i].t) {
      a = k[i];
      b = k[Math.min(i + 1, k.length - 1)];
    }
  }
  const f = a === b ? 0 : Easing.inOut(Easing.cubic)(Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))));
  const s = a.escala + (b.escala - a.escala) * f;
  const cx = a.cx + (b.cx - a.cx) * f;
  const cy = a.cy + (b.cy - a.cy) * f;
  const tx = Math.min(0, Math.max(PANEL.w - 1280 * s, PANEL.w / 2 - cx * s));
  const ty = Math.min(0, Math.max(PANEL.h - 720 * s, PANEL.h / 2 - cy * s));
  return { s, tx, ty };
}

const Gancho = ({ plan }: { plan: PlanV }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const e = spring({ frame: frame - 4, fps, config: { damping: 8, stiffness: 140 } });
  const temblor = t < 0.6 ? Math.sin(frame * 3.1) * (0.6 - t) * 14 : 0;
  const sale = interpolate(t, [plan.hook.fin - 0.2, plan.hook.fin], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill>
      <FondoRadar t={t} />
      <AbsoluteFill style={{ background: C.radar_claro, opacity: interpolate(t, [0.1, 0.5], [0.6, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) }} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', transform: `translateX(${temblor}px)` }}>
        <Img src={staticFile('generado/favicon.svg')} style={{ width: 230, height: 230, marginBottom: 20, filter: `drop-shadow(0 0 30px ${C.radar})`, transform: `scale(${Math.max(0, e)})` }} />
        <div style={{ fontFamily: FUENTE_DISPLAY, fontStretch: 'condensed', fontWeight: 900, fontSize: 250, lineHeight: 0.95, textAlign: 'center', color: C.ambar, textShadow: glow(C.ambar, 1.3), transform: `scale(${Math.max(0, e)})` }}>
          ¿TE
          <br />
          ANIMAS?
        </div>
        <div style={{ marginTop: 36, fontFamily: FUENTE_DISPLAY, fontStretch: 'condensed', fontWeight: 800, fontSize: 92, letterSpacing: '0.06em', color: C.radar_claro, textShadow: glow(C.radar, 0.8), opacity: interpolate(t, [0.8, 1.2], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) }}>BATALLA NAVAL</div>
      </AbsoluteFill>
      <AbsoluteFill style={{ background: C.radar_claro, opacity: sale * 0.5 }} />
    </AbsoluteFill>
  );
};

export const CierreV = ({ url, lineas = ['Te reto a una', 'batalla naval'] }: { url: string; lineas?: [string, string] }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const flash = interpolate(t, [0, 0.4], [0.7, 0], { extrapolateRight: 'clamp' });
  const tit = spring({ frame: frame - 4, fps, config: { damping: 9, stiffness: 110 } });
  const reto = spring({ frame: frame - 26, fps, config: { damping: 14, stiffness: 120 } });
  const bot = spring({ frame: frame - 55, fps, config: { damping: 11, stiffness: 140 } });
  const dir = interpolate(t, [2.2, 2.7], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const rafagas = [{ t0: 0.1, x: 540, y: 420, c: C.ambar }, { t0: 0.6, x: 200, y: 600, c: C.radar }, { t0: 1.0, x: 880, y: 560, c: C.radar_claro }, { t0: 1.6, x: 300, y: 1300, c: C.ambar }, { t0: 2.0, x: 800, y: 1250, c: C.radar }];
  return (
    <AbsoluteFill>
      <FondoRadar t={t + 3} intensidad={0.8} />
      {rafagas.map((r, i) => {
        const dt = t - r.t0;
        if (dt < 0 || dt > 1.6) return null;
        const k = dt / 1.6;
        return Array.from({ length: 24 }, (_, j) => {
          const ang = (j / 24) * Math.PI * 2 + random(`a${i}${j}`) * 0.3;
          const d = (130 + random(`v${i}${j}`) * 190) * (1 - Math.exp(-k * 3.2));
          return <div key={`${i}-${j}`} style={{ position: 'absolute', left: r.x + Math.cos(ang) * d, top: r.y + Math.sin(ang) * d + 120 * k * k, width: 11, height: 11, borderRadius: '50%', background: r.c, opacity: (1 - k) ** 1.5, boxShadow: `0 0 12px ${r.c}` }} />;
        });
      })}
      <AbsoluteFill style={{ background: C.radar_claro, opacity: flash }} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', paddingTop: 20, paddingBottom: 140 }}>
        <Img src={staticFile('generado/favicon.svg')} style={{ width: 150, height: 150, opacity: tit, filter: `drop-shadow(0 0 20px ${C.radar})`, marginBottom: 20 }} />
        <div style={{ fontFamily: FUENTE_DISPLAY, fontStretch: 'condensed', fontWeight: 900, fontSize: 250, lineHeight: 0.95, textAlign: 'center', textTransform: 'uppercase', color: C.radar, textShadow: glow(C.radar, 1.4), transform: `scale(${Math.max(0, tit)})` }}>
          Ven y
          <br />
          prueba
        </div>
        <div style={{ marginTop: 40, fontFamily: FUENTE_DISPLAY, fontStretch: 'condensed', fontWeight: 700, fontSize: 84, textAlign: 'center', lineHeight: 1.05, color: C.ambar, textShadow: `0 0 22px ${C.ambar}77`, opacity: reto, transform: `translateY(${(1 - reto) * 50}px)`, maxWidth: 940 }}>
          {lineas[0]}
          <br />
          {lineas[1]}
        </div>
        <div style={{ marginTop: 50, padding: '20px 70px', borderRadius: 16, border: `4px solid ${C.radar}`, background: C.verde, color: C.fondo, fontFamily: FUENTE_DISPLAY, fontStretch: 'condensed', fontWeight: 900, fontSize: 70, letterSpacing: '0.08em', textTransform: 'uppercase', boxShadow: `0 0 ${28 + 20 * Math.sin(t * 7)}px rgba(34,197,94,0.7)`, transform: `scale(${Math.max(0, bot) * (1 + 0.05 * Math.sin(t * 7))})` }}>Jugar ahora</div>
        <div style={{ marginTop: 34, fontFamily: FUENTE_MONO, fontSize: 43, color: C.radar_claro, opacity: dir, textShadow: `0 0 14px ${C.radar}66` }}>{url}</div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export const Vertical = ({ plan, audio = 'generado/mezcla_vertical.wav' }: { plan: PlanV; audio?: string }) => {
  useFuentes();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const f = (s: number) => Math.round(s * fps);
  const cam = camara_en(t, plan.camara);
  const metraje = staticFile('generado/metraje_crudo.webm');
  const seg = plan.segmentos.find((s) => t >= s.out_ini && t < s.out_fin);
  const en_metraje = t >= plan.hook.fin - 0.001 && t < plan.cierre.ini;
  const sub = plan.subtitulos.find((x) => t >= x.ini && t < x.fin + 0.05);
  return (
    <AbsoluteFill style={{ background: C.fondo }}>
      <Audio src={staticFile(audio)} />
      <Sequence from={0} durationInFrames={f(plan.hook.fin)}>
        <Gancho plan={plan} />
      </Sequence>

      <AbsoluteFill style={{ opacity: en_metraje ? 1 : 0 }}>
        <FondoRadar t={t} intensidad={0.6} />
        {/* panel con el metraje reencuadrado a vertical: radar enemigo, impacto y hundimiento */}
        <div style={{ position: 'absolute', left: PANEL.x, top: PANEL.y, width: PANEL.w, height: PANEL.h, overflow: 'hidden', borderTop: `5px solid ${C.radar}`, borderBottom: `5px solid ${C.radar}`, boxShadow: `0 0 40px ${C.radar}55`, background: '#000' }}>
          <div style={{ position: 'absolute', left: 0, top: 0, width: 1280, height: 720, transformOrigin: '0 0', transform: `translate(${cam.tx}px, ${cam.ty}px) scale(${cam.s})` }}>
            {plan.segmentos.map((s) => {
              const nat = Math.max(1, f(s.out_fin - s.out_ini - s.espera));
              const esp = f(s.out_fin) - f(s.out_ini) - nat;
              return (
                <Sequence key={s.id} from={f(s.out_ini)} durationInFrames={Math.max(1, f(s.out_fin) - f(s.out_ini))}>
                  <Sequence from={0} durationInFrames={nat}>
                    <OffthreadVideo src={metraje} startFrom={f(s.src_ini)} playbackRate={s.vel} muted style={{ width: 1280, height: 720 }} />
                  </Sequence>
                  {esp > 0 && (
                    <Sequence from={nat} durationInFrames={esp}>
                      <Freeze frame={0}>
                        <OffthreadVideo src={metraje} startFrom={Math.max(0, f(s.src_fin) - 1)} muted style={{ width: 1280, height: 720 }} />
                      </Freeze>
                    </Sequence>
                  )}
                </Sequence>
              );
            })}
            {plan.senales
              .filter((x) => t >= x.ini && t <= x.fin)
              .map((x, i) => {
                const dt = t - x.ini;
                const e = spring({ frame: Math.round(dt * 30), fps: 30, config: { damping: 11, stiffness: 160 } });
                const sale = interpolate(t, [x.fin - 0.25, x.fin], [1, 0], { extrapolateLeft: 'clamp' });
                const d = Math.max(x.caja.width, x.caja.height) + 30;
                const onda = (dt * 1.3) % 1;
                const pos = { position: 'absolute' as const, left: x.caja.x + x.caja.width / 2 - d / 2, top: x.caja.y + x.caja.height / 2 - d / 2, width: d, height: d, borderRadius: '50%' };
                return (
                  <div key={i} style={{ opacity: sale }}>
                    <div style={{ ...pos, border: `3px solid ${C.ambar}`, boxShadow: `0 0 10px ${C.ambar}`, transform: `scale(${(2.4 - 1.4 * e) * (1 + 0.06 * Math.sin(dt * 9))})` }} />
                    <div style={{ ...pos, border: `2px solid ${C.ambar}`, transform: `scale(${1 + onda * 0.9})`, opacity: (1 - onda) * 0.7 }} />
                  </div>
                );
              })}
          </div>
        </div>
        {en_metraje && seg && <Rotulo seg={seg} t={t} />}
        {en_metraje && (
          <div style={{ position: 'absolute', left: 60, right: 60, top: 160, height: 8, borderRadius: 4, background: 'rgba(255,255,255,0.12)' }}>
            <div style={{ width: `${Math.min(1, t / plan.duracion) * 100}%`, height: '100%', borderRadius: 4, background: `linear-gradient(90deg, ${C.verde}, ${C.ambar})` }} />
          </div>
        )}
      </AbsoluteFill>

      {en_metraje && sub && <Subtitulo texto={sub.texto} ini={sub.ini} fin={sub.fin} t={t} />}

      <Sequence from={f(plan.cierre.ini)} durationInFrames={Math.max(1, f(plan.cierre.fin) - f(plan.cierre.ini))}>
        <CierreV url={plan.url} />
      </Sequence>
    </AbsoluteFill>
  );
};

const Rotulo = ({ seg, t }: { seg: PlanV['segmentos'][number]; t: number }) => {
  const e = spring({ frame: Math.round((t - seg.out_ini) * 30), fps: 30, config: { damping: 13, stiffness: 130 } });
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 185, display: 'flex', justifyContent: 'center', gap: 20, transform: `scale(${Math.max(0, e)})` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 22, padding: '12px 44px 12px 14px', border: `4px solid ${C.ambar}`, borderRadius: 24, background: C.panel, boxShadow: glow(C.ambar, 0.5) }}>
        <div style={{ width: 92, height: 92, borderRadius: '50%', background: C.ambar, color: C.fondo, display: 'grid', placeItems: 'center', fontFamily: FUENTE_DISPLAY, fontStretch: 'condensed', fontWeight: 900, fontSize: 70 }}>{seg.rotulo.num}</div>
        <div style={{ fontFamily: FUENTE_DISPLAY, fontStretch: 'condensed', fontWeight: 900, fontSize: 82, letterSpacing: '0.03em', textTransform: 'uppercase', color: C.radar_claro, textShadow: `0 0 18px ${C.radar}88` }}>{seg.rotulo.texto}</div>
      </div>
      {seg.etiqueta && <div style={{ position: 'absolute', right: 40, top: 1330 - 185, padding: '8px 22px', border: `3px solid ${C.ambar}`, borderRadius: 12, background: C.panel, color: C.ambar, fontFamily: FUENTE_DISPLAY, fontStretch: 'condensed', fontWeight: 800, fontSize: 46 }}>{seg.etiqueta}</div>}
    </div>
  );
};

export const Subtitulo = ({ texto, ini, fin, t }: { texto: string; ini: number; fin: number; t: number }) => {
  const a = interpolate(t, [ini, ini + 0.12, fin - 0.1, fin], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <div style={{ position: 'absolute', left: 50, right: 50, bottom: SUB_BOTTOM, display: 'flex', justifyContent: 'center', opacity: a, transform: `translateY(${(1 - a) * 16}px)` }}>
      <div style={{ padding: '16px 34px', borderRadius: 20, border: `3px solid ${C.radar}99`, background: 'rgba(3,10,7,0.88)', color: '#eafff1', fontFamily: FUENTE_DISPLAY, fontStretch: 'condensed', fontWeight: 700, fontSize: 64, lineHeight: 1.12, textAlign: 'center', textShadow: '0 2px 8px #000', boxShadow: '0 8px 30px rgba(0,0,0,0.7)' }}>{texto}</div>
    </div>
  );
};
