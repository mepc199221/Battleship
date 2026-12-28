import { useT } from '../i18n/contexto';
import { url_publica } from '../services/url_publica';
import ClipShare from '../online/ClipShare';
import { CLIP_NAME, CLIP_URL, mensaje_reto, whatsapp_url } from '../online/share';

/** «Reta a tus amigos»: clip vertical (9:16) con controles y botones para compartirlo por WhatsApp o descargarlo. No se reproduce solo. */
export default function RetoClip() {
  const { t } = useT();
  const link = typeof window === 'undefined' ? '' : `${window.location.origin}${window.location.pathname}`;
  const message = mensaje_reto(link);
  return (
    <section aria-labelledby="home-reto-titulo" data-testid="home-reto" className="panel p-3 sm:p-5">
      <h2 id="home-reto-titulo" className="font-display mb-3 text-2xl tracking-wide text-radar-300">
        {t('home.reto.titulo')}
      </h2>
      <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
        <video
          data-testid="home-reto-video"
          className="aspect-[9/16] w-full max-w-[200px] shrink-0 rounded border border-radar-600 bg-radar-950"
          controls
          playsInline
          preload="metadata"
          poster={url_publica('demo/reto_vertical.jpg')}
          aria-label={t('home.reto.video_etiqueta')}
        >
          <source src={CLIP_URL} type="video/mp4" />
          <source src={url_publica('demo/reto_vertical.webm')} type="video/webm" />
        </video>
        <div className="min-w-0 flex-1 space-y-2">
          <p className="text-sm text-radar-300">{t('home.reto.texto')}</p>
          <ClipShare message={message} testid_prefix="home-reto" />
          <a data-testid="home-reto-whatsapp" href={whatsapp_url(message)} target="_blank" rel="noopener noreferrer" className="btn block w-full text-center">
            {t('home.reto.whatsapp')}
          </a>
          <a data-testid="home-reto-download" href={CLIP_URL} download={CLIP_NAME} className="btn block w-full text-center">
            {t('home.reto.descargar')}
          </a>
        </div>
      </div>
    </section>
  );
}
