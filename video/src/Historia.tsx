import { AbsoluteFill, Audio, Easing, Img, interpolate, OffthreadVideo, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { C, FUENTE_DISPLAY, FUENTE_MONO, glow } from './estilo';
import { FondoRadar } from './Intro';
import { CierreV, Subtitulo, useFuentes } from './Vertical';

export interface PlanH {
  fps: number;
  ancho: number;
  alto: number;
  url: string;
  duracion: number;
  frames: number;
  hook: { ini: number; fin: number };
  segmentos: { id: string; toma: string; src_ini: number; src_fin: number; vel: number; out_ini: number; out_fin: number; rotulo: { num: number; texto: string }; etiqueta: string | null; cam: [number, number][] }[];
  chat: { lado: 'r' | 'y'; texto: string; t: number; escribiendo: number }[];
  subtitulos: { ini: number; fin: number; texto: string }[];
  cierre: { ini: number; fin: number };
}

// Disposición (zona segura de WhatsApp: 150 px arriba y 250 abajo sin texto importante). Segundo episodio: chat arriba, metraje real debajo.
const HEADER_Y = 150;
const CHAT_Y = 275;
const CHAT_H = 320;
const CHIP_Y = 607;
const PANEL = { y: 705, w: 1080, h: 860 };
const ESC = 1080 / 780; // el metraje (780x1688) se escala al ancho del panel
const SRC = { w: 780, h: 1688 };
const HORA = '21:07';

const Burbuja = ({ lado, texto, aparece, grande = false }: { lado: 'r' | 'y'; texto: string; aparece: number; grande?: boolean }) => {
  const mia = lado === 'y';
  const e = Math.max(0, aparece);
  return (
    <div style={{ display: 'flex', justifyContent: mia ? 'flex-end' : 'flex-start', opacity: Math.min(1, e * 1.6), transform: `translateY(${(1 - e) * 36}px) scale(${0.86 + 0.14 * e})`, transformOrigin: mia ? '100% 100%' : '0% 100%' }}>
      <div style={{ maxWidth: grande ? 900 : 800, padding: grande ? '30px 40px 22px' : '18px 28px 12px', borderRadius: 30, borderBottomLeftRadius: mia ? 30 : 8, borderBottomRightRadius: mia ? 8 : 30, border: `3px solid ${mia ? C.verde : `${C.radar}88`}`, background: mia ? C.radar_oscuro : C.panel, boxShadow: `0 6px 26px rgba(0,0,0,0.55), 0 0 18px ${mia ? C.verde : C.radar}33`, fontFamily: FUENTE_MONO, fontSize: grande ? 66 : 42, lineHeight: 1.18, color: '#eafff1' }}>
        {texto}
        <div style={{ fontSize: grande ? 28 : 23, textAlign: 'right', marginTop: 4, color: C.radar_claro, opacity: 0.8 }}>
          {HORA} {mia ? '✓✓' : ''}
        </div>
      </div>
    </div>
  );
};

const Escribiendo = ({ lado, t }: { lado: 'r' | 'y'; t: number }) => (
  <div style={{ display: 'flex', justifyContent: lado === 'y' ? 'flex-end' : 'flex-start' }}>
    <div style={{ display: 'flex', gap: 12, padding: '22px 30px', borderRadius: 30, border: `3px solid ${lado === 'y' ? C.verde : `${C.radar}88`}`, background: lado === 'y' ? C.radar_oscuro : C.panel }}>
      {[0, 1, 2].map((i) => (
        <div key={i} style={{ width: 20, height: 20, borderRadius: '50%', background: C.radar_claro, opacity: 0.45 + 0.55 * Math.max(0, Math.sin(t * 9 - i * 0.9)) }} />
      ))}
    </div>
  </div>
);

const Cabecera = ({ escribiendo }: { escribiendo: boolean }) => (
  <div style={{ position: 'absolute', left: 0, right: 0, top: HEADER_Y, height: 112, display: 'flex', alignItems: 'center', gap: 24, padding: '0 40px', background: 'rgba(3,10,7,0.92)', borderTop: `3px solid ${C.radar}66`, borderBottom: `3px solid ${C.radar}66` }}>
    <div style={{ fontFamily: FUENTE_MONO, fontSize: 64, color: C.radar_claro, lineHeight: 1 }}>‹</div>
    <div style={{ width: 80, height: 80, borderRadius: '50%', border: `3px solid ${C.radar}`, background: C.fondo2, display: 'grid', placeItems: 'center', boxShadow: `0 0 16px ${C.radar}55` }}>
      <Img src={staticFile('generado/favicon.svg')} style={{ width: 52, height: 52 }} />
    </div>
    <div>
      <div style={{ fontFamily: FUENTE_DISPLAY, fontStretch: 'condensed', fontWeight: 800, fontSize: 50, color: C.radar_claro, letterSpacing: '0.02em', lineHeight: 1.05 }}>Capitán Rival</div>
      <div style={{ fontFamily: FUENTE_MONO, fontSize: 30, color: escribiendo ? C.ambar : C.radar }}>{escribiendo ? 'escribiendo…' : 'en línea'}</div>
    </div>
  </div>
);

const Gancho = ({ plan }: { plan: PlanH }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const e = spring({ frame: frame - 4, fps, config: { damping: 9, stiffness: 140 } });
  const m = plan.chat[0];
  const sale = interpolate(t, [plan.hook.fin - 0.2, plan.hook.fin], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const ap = spring({ frame: Math.round((t - m.t) * fps), fps, config: { damping: 13, stiffness: 150 } });
  const teclea = t >= m.escribiendo && t < m.t;
  return (
    <AbsoluteFill>
      <FondoRadar t={t} />
      <AbsoluteFill style={{ background: C.radar_claro, opacity: interpolate(t, [0.1, 0.5], [0.5, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) }} />
      <AbsoluteFill style={{ alignItems: 'center', paddingTop: 330 }}>
        <Img src={staticFile('generado/favicon.svg')} style={{ width: 170, height: 170, filter: `drop-shadow(0 0 26px ${C.radar})`, transform: `scale(${Math.max(0, e)})` }} />
        <div style={{ marginTop: 22, padding: '8px 34px', border: `3px solid ${C.ambar}`, borderRadius: 14, color: C.ambar, fontFamily: FUENTE_MONO, fontSize: 42, letterSpacing: '0.18em', opacity: e }}>EPISODIO 2</div>
        <div style={{ marginTop: 28, fontFamily: FUENTE_DISPLAY, fontStretch: 'condensed', fontWeight: 900, fontSize: 215, lineHeight: 0.92, textAlign: 'center', color: C.ambar, textShadow: glow(C.ambar, 1.2), transform: `scale(${Math.max(0, e)})` }}>
          MODO
          <br />
          HISTORIA
        </div>
        <div style={{ width: 900, marginTop: 70, minHeight: 250 }}>
          {teclea && <Escribiendo lado="r" t={t} />}
          {t >= m.t && <Burbuja lado={m.lado} texto={m.texto} aparece={ap} grande />}
        </div>
      </AbsoluteFill>
      <AbsoluteFill style={{ background: C.radar_claro, opacity: sale * 0.45 }} />
    </AbsoluteFill>
  );
};

const camara_y = (u: number, k: [number, number][]) => {
  let a = k[0];
  let b = k[0];
  for (let i = 0; i < k.length; i++) {
    if (u >= k[i][0]) {
      a = k[i];
      b = k[Math.min(i + 1, k.length - 1)];
    }
  }
  const f = a === b ? 0 : Easing.inOut(Easing.cubic)(Math.min(1, Math.max(0, (u - a[0]) / (b[0] - a[0]))));
  return a[1] + (b[1] - a[1]) * f;
};

const Rotulo = ({ seg, t }: { seg: PlanH['segmentos'][number]; t: number }) => {
  const e = spring({ frame: Math.round((t - seg.out_ini) * 30), fps: 30, config: { damping: 13, stiffness: 130 } });
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: CHIP_Y, display: 'flex', justifyContent: 'center', transform: `scale(${Math.max(0, e)})` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 22, padding: '8px 44px 8px 10px', border: `4px solid ${C.ambar}`, borderRadius: 24, background: C.panel, boxShadow: glow(C.ambar, 0.5) }}>
        <div style={{ width: 66, height: 66, borderRadius: '50%', background: C.ambar, color: C.fondo, display: 'grid', placeItems: 'center', fontFamily: FUENTE_DISPLAY, fontStretch: 'condensed', fontWeight: 900, fontSize: 52 }}>{seg.rotulo.num}</div>
        <div style={{ fontFamily: FUENTE_DISPLAY, fontStretch: 'condensed', fontWeight: 900, fontSize: 62, letterSpacing: '0.03em', textTransform: 'uppercase', color: C.radar_claro, textShadow: `0 0 18px ${C.radar}88` }}>{seg.rotulo.texto}</div>
      </div>
    </div>
  );
};

export const Historia = ({ plan, audio = 'generado/base_historia.wav' }: { plan: PlanH; audio?: string }) => {
  useFuentes();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const f = (s: number) => Math.round(s * fps);
  const en_chat = t >= plan.hook.fin - 0.001 && t < plan.cierre.ini;
  const seg = plan.segmentos.find((s) => t >= s.out_ini && t < s.out_fin);
  const sub = plan.subtitulos.find((x) => t >= x.ini && t < x.fin + 0.05);
  const llegados = plan.chat.filter((m) => t >= m.t);
  const visibles = llegados.slice(-2);
  const tecleando = plan.chat.find((m) => t >= m.escribiendo && t < m.t);
  const rotulo_visible = seg && en_chat;
  const mostrar = (m: PlanH['chat'][number]) => (
    <Burbuja key={m.t} lado={m.lado} texto={m.texto} aparece={spring({ frame: Math.round((t - m.t) * fps), fps, config: { damping: 13, stiffness: 150 } })} />
  );
  return (
    <AbsoluteFill style={{ background: C.fondo }}>
      <Audio src={staticFile(audio)} />
      <Sequence from={0} durationInFrames={f(plan.hook.fin)}>
        <Gancho plan={plan} />
      </Sequence>

      <AbsoluteFill style={{ opacity: en_chat ? 1 : 0 }}>
        <FondoRadar t={t} intensidad={0.6} />
        <Cabecera escribiendo={Boolean(tecleando)} />
        <div style={{ position: 'absolute', left: 40, right: 40, top: CHAT_Y, height: CHAT_H, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', gap: 14, overflow: 'hidden', WebkitMaskImage: 'linear-gradient(to bottom, transparent 0, #000 46px)', maskImage: 'linear-gradient(to bottom, transparent 0, #000 46px)' }}>
          {visibles.length === 2 && visibles[0] ? mostrar(visibles[0]) : visibles.length === 1 && null}
          {visibles.length > 0 && mostrar(visibles[visibles.length - 1])}
          {tecleando && tecleando.t > t && <Escribiendo lado={tecleando.lado} t={t} />}
        </div>
        {rotulo_visible && <Rotulo seg={seg} t={t} />}
        {/* panel con el metraje real del juego (390x844 css, factor 2), recortado a la zona útil de cada tramo */}
        <div style={{ position: 'absolute', left: 0, top: PANEL.y, width: PANEL.w, height: PANEL.h, overflow: 'hidden', borderTop: `5px solid ${C.radar}`, borderBottom: `5px solid ${C.radar}`, boxShadow: `0 0 40px ${C.radar}55`, background: '#030a07' }}>
          {plan.segmentos.map((s) => {
            const dentro = t >= s.out_ini - 0.001 && t < s.out_fin;
            const u = Math.min(1, Math.max(0, (t - s.out_ini) / (s.out_fin - s.out_ini)));
            const y = camara_y(u, s.cam);
            return (
              <Sequence key={s.id} from={f(s.out_ini)} durationInFrames={Math.max(1, f(s.out_fin) - f(s.out_ini))}>
                <div style={{ position: 'absolute', left: 0, top: 0, width: SRC.w, height: SRC.h, transformOrigin: '0 0', transform: `translate(0px, ${-y * ESC}px) scale(${ESC})`, visibility: dentro ? 'visible' : 'hidden' }}>
                  <OffthreadVideo src={staticFile(`generado/historia/${s.toma}.mp4`)} startFrom={f(s.src_ini)} playbackRate={s.vel} muted style={{ width: SRC.w, height: SRC.h }} />
                </div>
              </Sequence>
            );
          })}
          {seg && en_chat && seg.etiqueta && (
            <div style={{ position: 'absolute', left: 0, right: 0, top: 18, display: 'flex', justifyContent: 'center' }}>
              <div style={{ padding: '8px 26px', border: `3px solid ${C.ambar}`, borderRadius: 12, background: C.panel, color: C.ambar, fontFamily: FUENTE_MONO, fontSize: 34 }}>{seg.etiqueta}</div>
            </div>
          )}
        </div>
      </AbsoluteFill>

      {en_chat && sub && <Subtitulo texto={sub.texto} ini={sub.ini} fin={sub.fin} t={t} />}

      <Sequence from={f(plan.cierre.ini)} durationInFrames={Math.max(1, f(plan.cierre.fin) - f(plan.cierre.ini))}>
        <CierreV url={plan.url} lineas={['Te reto a conquistar', 'los mares']} />
      </Sequence>
    </AbsoluteFill>
  );
};
