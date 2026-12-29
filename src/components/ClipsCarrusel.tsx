import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CLIPS_COMPARTIR, texto_reto } from '../data/clips_compartir';
import { share_clip_ref } from '../online/share';
import { useT } from '../i18n/contexto';

type estado = 'idle' | 'busy' | 'shared' | 'whatsapp' | 'downloaded';

const reducido = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Carrusel de clips para compartir el reto (portada). Solo el clip visible carga y se reproduce; nunca arranca solo. */
export default function ClipsCarrusel() {
  const { t } = useT();
  const clips = CLIPS_COMPARTIR;
  const [activo, set_activo] = useState(0);
  const [reproduciendo, set_reproduciendo] = useState<number | null>(null);
  const [estados, set_estados] = useState<Record<string, estado>>({});
  const pista = useRef<HTMLDivElement>(null);
  const videos = useRef<(HTMLVideoElement | null)[]>([]);
  const arrastre = useRef<{ x: number; id: number } | null>(null);
  const link = typeof window === 'undefined' ? '' : `${window.location.origin}${window.location.pathname}`;
  const n = clips.length;

  const ir = useCallback(
    (i: number) => {
      const k = Math.max(0, Math.min(n - 1, i));
      set_activo(k);
      const p = pista.current;
      if (p) p.scrollTo({ left: k * p.clientWidth, behavior: reducido() ? 'auto' : 'smooth' });
    },
    [n],
  );

  // Solo la diapositiva visible reproduce: las demás se pausan; las no visibles son inertes (sin foco ni lectura)
  useEffect(() => {
    videos.current.forEach((v, i) => {
      if (v && i !== activo && !v.paused) v.pause();
    });
    set_reproduciendo((r) => (r !== null && r !== activo ? null : r));
  }, [activo]);

  const alternar = (i: number) => {
    const v = videos.current[i];
    if (!v) return;
    if (v.paused) void v.play().catch(() => undefined);
    else v.pause();
  };

  const compartir = async (i: number) => {
    const c = clips[i];
    set_estados((e) => ({ ...e, [c.id]: 'busy' }));
    const r = await share_clip_ref({ url: c.mp4, name: c.archivo }, texto_reto(c, link));
    set_estados((e) => ({ ...e, [c.id]: r === 'cancelled' ? 'idle' : r }));
  };

  const textos = useMemo(() => clips.map((c) => texto_reto(c, link)), [clips, link]);

  return (
    <section
      aria-labelledby="clips-titulo"
      aria-roledescription="carrusel"
      data-testid="clips-carrusel"
      className="panel p-3 sm:p-5"
      onKeyDown={(e) => {
        if (e.target instanceof HTMLElement && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          ir(activo - 1);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          ir(activo + 1);
        }
      }}
    >
      <h2 id="clips-titulo" className="font-display mb-3 text-2xl tracking-wide text-radar-300">
        {t('home.reto.titulo')}
      </h2>
      <div className="mx-auto w-full max-w-[300px]">
        <div
          ref={pista}
          data-testid="clips-pista"
          role="group"
          aria-label={t('home.clips.grupo')}
          tabIndex={0}
          className="flex snap-x snap-mandatory overflow-x-auto rounded motion-safe:scroll-smooth focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          style={{ touchAction: 'pan-x pan-y' }}
          onScroll={(e) => {
            const p = e.currentTarget;
            const k = Math.round(p.scrollLeft / Math.max(1, p.clientWidth));
            if (k !== activo) set_activo(Math.max(0, Math.min(n - 1, k)));
          }}
          onPointerDown={(e) => {
            if (e.pointerType === 'touch' || (e.target as HTMLElement).closest('button, a')) return; // el dedo usa el desplazamiento nativo
            arrastre.current = { x: e.clientX, id: e.pointerId };
          }}
          onPointerUp={(e) => {
            const a = arrastre.current;
            arrastre.current = null;
            if (!a || a.id !== e.pointerId) return;
            const dx = e.clientX - a.x;
            if (Math.abs(dx) > 50) ir(activo + (dx < 0 ? 1 : -1));
          }}
          onPointerCancel={() => (arrastre.current = null)}
        >
          {clips.map((c, i) => (
            <div
              key={c.id}
              role="group"
              aria-roledescription="diapositiva"
              aria-label={`${i + 1} de ${n}`}
              data-testid={`clips-slide-${i + 1}`}
              data-activa={i === activo ? 'true' : 'false'}
              ref={(el) => {
                if (el) (el as HTMLElement & { inert: boolean }).inert = i !== activo;
              }}
              className="w-full shrink-0 snap-center space-y-2"
            >
              <div className="relative">
                <video
                  ref={(el) => {
                    videos.current[i] = el;
                  }}
                  data-testid={`clips-video-${i + 1}`}
                  className="aspect-[9/16] w-full rounded border border-radar-600 bg-radar-950"
                  playsInline
                  preload={i === activo ? 'metadata' : 'none'}
                  poster={c.poster}
                  aria-label={c.aria}
                  lang={c.idioma}
                  onPlay={() => set_reproduciendo(i)}
                  onPause={() => set_reproduciendo((r) => (r === i ? null : r))}
                  onEnded={() => set_reproduciendo((r) => (r === i ? null : r))}
                  onClick={() => alternar(i)}
                >
                  <source src={c.mp4} type="video/mp4" />
                  <source src={c.webm} type="video/webm" />
                </video>
                <button
                  type="button"
                  data-testid={`clips-play-${i + 1}`}
                  aria-label={`${reproduciendo === i ? t('home.clips.pausar') : t('home.clips.reproducir')}: ${c.titulo}`}
                  className={`absolute bottom-2 left-2 grid h-11 min-w-11 place-items-center rounded-full border border-radar-400 bg-radar-950/85 px-3 text-lg text-radar-200 ${reproduciendo === i ? 'opacity-80' : ''}`}
                  onClick={() => alternar(i)}
                >
                  {reproduciendo === i ? '⏸' : '▶'}
                </button>
              </div>
              <h3 className="font-display text-lg text-radar-200">{c.titulo}</h3>
              <p className="text-xs text-radar-300">{c.descripcion}</p>
              <button type="button" data-testid={`clips-share-${i + 1}`} className="btn w-full" disabled={estados[c.id] === 'busy'} onClick={() => void compartir(i)}>
                {t('home.clips.compartir')}
              </button>
              <a data-testid={`clips-download-${i + 1}`} href={c.mp4} download={c.archivo} className="btn block w-full text-center">
                {t('home.reto.descargar')}
              </a>
              {estados[c.id] && estados[c.id] !== 'idle' && estados[c.id] !== 'busy' && (
                <p data-testid={`clips-status-${i + 1}`} role="status" className="text-xs text-radar-400">
                  {estados[c.id] === 'shared' && t('home.clips.estado_compartido')}
                  {estados[c.id] === 'whatsapp' && t('home.clips.estado_whatsapp')}
                  {estados[c.id] === 'downloaded' && t('home.clips.estado_descargado')}
                </p>
              )}
              <span hidden data-testid={`clips-texto-${i + 1}`}>
                {textos[i]}
              </span>
            </div>
          ))}
        </div>
        <div className="mt-3 flex items-center justify-between gap-2">
          <button type="button" data-testid="clips-prev" aria-label={t('home.clips.anterior')} className="btn min-h-11 min-w-11" disabled={activo === 0} onClick={() => ir(activo - 1)}>
            ‹
          </button>
          <div className="flex items-center gap-1" role="group" aria-label={t('home.clips.elegir')}>
            {clips.map((c, i) => (
              <button
                key={c.id}
                type="button"
                data-testid={`clips-dot-${i + 1}`}
                aria-label={`Ir al clip ${i + 1} de ${n}: ${c.titulo}`}
                aria-current={i === activo ? 'true' : undefined}
                className="grid h-11 w-8 place-items-center"
                onClick={() => ir(i)}
              >
                <span className={`block h-3 w-3 rounded-full border border-radar-400 ${i === activo ? 'bg-amber-400' : 'bg-transparent'}`} />
              </button>
            ))}
          </div>
          <button type="button" data-testid="clips-next" aria-label={t('home.clips.siguiente')} className="btn min-h-11 min-w-11" disabled={activo === n - 1} onClick={() => ir(activo + 1)}>
            ›
          </button>
        </div>
      </div>
    </section>
  );
}
