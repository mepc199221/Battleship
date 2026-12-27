import { useRef, useState } from 'react';

const closing_title = 'Ven y prueba';
const closing_text = 'Te reto a una batalla naval';

interface demo_video_props {
  /** Acción del botón final: abre el modo online si está disponible, o la partida contra la computadora. */
  on_play: () => void;
  play_label: string;
}

/**
 * Video de la partida con audio incrustado (narración, efectos y música; ver video/ y docs/diseno/GUION_VIDEO.md).
 * No se reproduce solo. Al terminar muestra la invitación «Ven y prueba · Te reto a una batalla naval».
 * Los subtítulos están grabados en la imagen; la pista de subtítulos es opcional (menú del reproductor).
 */
export default function DemoVideo({ on_play, play_label }: demo_video_props) {
  const video = useRef<HTMLVideoElement>(null);
  const [ended, set_ended] = useState(false);

  return (
    <div className="relative">
      <video
        ref={video}
        data-testid="home-demo-video"
        className="aspect-video w-full rounded border border-radar-600 bg-radar-950"
        controls
        playsInline
        preload="metadata"
        poster="./demo/poster.jpg"
        aria-describedby="home-demo-texto"
        onPlay={() => set_ended(false)}
        onEnded={() => set_ended(true)}
      >
        <source src="./demo/partida.mp4" type="video/mp4" />
        <source src="./demo/partida.webm" type="video/webm" />
        <track kind="captions" src="./demo/partida.es.vtt" srcLang="es" label="Español" />
        Su navegador no reproduce vídeo. Descargue la partida de demostración desde ./demo/partida.mp4.
      </video>

      {ended && (
        <div
          data-testid="home-demo-cta"
          role="group"
          aria-label="Invitación a jugar"
          className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded bg-radar-950/90 p-4 text-center"
        >
          <p className="font-display text-4xl font-black uppercase tracking-wide text-radar-300 sm:text-6xl">{closing_title}</p>
          <p className="font-display text-xl text-amber-400 sm:text-3xl">{closing_text}</p>
          <button type="button" data-testid="home-demo-cta-play" className="btn btn-primary mt-2 px-6 py-3" onClick={on_play}>
            {play_label}
          </button>
          <button
            type="button"
            data-testid="home-demo-replay"
            className="btn px-3 py-1 text-xs"
            onClick={() => {
              set_ended(false);
              if (video.current) {
                video.current.currentTime = 0;
                void video.current.play();
              }
            }}
          >
            ↺ Ver otra vez
          </button>
        </div>
      )}
    </div>
  );
}
