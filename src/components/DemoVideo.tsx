import { useEffect, useRef, useState } from 'react';
import { demo_closing_text, demo_closing_title, demo_narration } from '../data/demo_narracion';
import { speak_es } from '../services/radio_speech';

interface demo_video_props {
  /** Acción del botón final: abre el modo online si está disponible, o la partida contra la computadora. */
  on_play: () => void;
  play_label: string;
}

/**
 * Video de la partida con narración en voz (síntesis del navegador, español latino) y cierre «Ven y prueba, te reto a una batalla naval».
 * El archivo de video no tiene audio: la voz se dice en sincronía con los subtítulos, y se puede apagar.
 */
export default function DemoVideo({ on_play, play_label }: demo_video_props) {
  const video = useRef<HTMLVideoElement>(null);
  const spoken = useRef(-1); // índice de la última frase dicha
  const [narrate, set_narrate] = useState(true);
  const [ended, set_ended] = useState(false);
  const narrate_ref = useRef(true);
  narrate_ref.current = narrate;

  function stop_speech() {
    try {
      window.speechSynthesis?.cancel();
    } catch {
      /* sin síntesis de voz */
    }
  }

  function sync() {
    const el = video.current;
    if (!el || !narrate_ref.current) return;
    let idx = -1;
    demo_narration.forEach((cue, i) => {
      if (el.currentTime >= cue.start) idx = i;
    });
    if (idx > spoken.current) {
      spoken.current = idx;
      speak_es(demo_narration[idx].text, true);
    }
  }

  useEffect(() => stop_speech, []);

  return (
    <div className="relative">
      <video
        ref={video}
        data-testid="home-demo-video"
        className="aspect-video w-full rounded border border-radar-600 bg-radar-950"
        controls
        muted
        playsInline
        preload="metadata"
        poster="./demo/poster.jpg"
        aria-describedby="home-demo-texto"
        onPlay={() => set_ended(false)}
        onTimeUpdate={sync}
        onPause={stop_speech}
        onSeeked={() => {
          const el = video.current;
          stop_speech();
          if (!el) return;
          // tras saltar en el tiempo, se vuelve a narrar desde la frase que corresponde
          let idx = -1;
          demo_narration.forEach((cue, i) => {
            if (el.currentTime >= cue.start) idx = i;
          });
          spoken.current = idx - 1;
        }}
        onEnded={() => {
          set_ended(true);
          spoken.current = -1;
          if (narrate_ref.current) speak_es(`${demo_closing_title}. ${demo_closing_text}.`, true);
        }}
      >
        <source src="./demo/partida.webm" type="video/webm" />
        <track kind="captions" src="./demo/partida.es.vtt" srcLang="es" label="Español" default />
        Su navegador no reproduce vídeo. Descargue la partida de demostración desde ./demo/partida.webm.
      </video>

      {ended && (
        <div
          data-testid="home-demo-cta"
          role="group"
          aria-label="Invitación a jugar"
          className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded bg-radar-950/90 p-4 text-center"
        >
          <p className="font-display text-4xl font-black uppercase tracking-wide text-radar-300 sm:text-6xl">{demo_closing_title}</p>
          <p className="font-display text-xl text-amber-400 sm:text-3xl">{demo_closing_text}</p>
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

      <label className="mt-2 flex items-center gap-2 text-xs text-radar-300">
        <input
          type="checkbox"
          data-testid="home-demo-narration"
          checked={narrate}
          onChange={(e) => {
            set_narrate(e.target.checked);
            if (!e.target.checked) stop_speech();
          }}
        />
        🔊 Narración con voz (usa las voces de su dispositivo)
      </label>
    </div>
  );
}
