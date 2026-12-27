import { useEffect, useRef, useState } from 'react';
import { default_demo_voice, demo_voice_label, demo_voice_storage_key, demo_voices } from '../data/demo_voces';

const closing_title = 'Ven y prueba';
const closing_text = 'Te reto a una batalla naval';
const DRIFT = 0.25; // s: deriva máxima tolerada entre la voz y la imagen

interface demo_video_props {
  /** Acción del botón final: abre el modo online si está disponible, o la partida contra la computadora. */
  on_play: () => void;
  play_label: string;
}

function stored_voice(): string {
  try {
    const id = localStorage.getItem(demo_voice_storage_key);
    if (id && demo_voices.some((v) => v.id === id)) return id;
  } catch {
    /* sin almacenamiento */
  }
  return default_demo_voice;
}

/**
 * Video base (imagen, subtítulos, música y efectos) más una pista de narración elegible en un <audio> oculto,
 * sincronizada con el video por eventos. No se reproduce solo. Al terminar muestra «Ven y prueba · Te reto a una batalla naval».
 * Si la voz no carga, el video sigue con música y efectos y se muestra un aviso discreto.
 */
export default function DemoVideo({ on_play, play_label }: demo_video_props) {
  const video = useRef<HTMLVideoElement>(null);
  const voice = useRef<HTMLAudioElement>(null);
  const [ended, set_ended] = useState(false);
  const [voice_id, set_voice_id] = useState(stored_voice);
  const [voice_failed, set_voice_failed] = useState(false);

  const countries = [...new Set(demo_voices.map((v) => v.country))];

  /** Copia al audio el estado del video: posición, velocidad, volumen y silencio. */
  function align(force = false) {
    const v = video.current;
    const a = voice.current;
    if (!v || !a) return;
    if (a.playbackRate !== v.playbackRate) a.playbackRate = v.playbackRate;
    if (a.volume !== v.volume) a.volume = v.volume;
    if (a.muted !== v.muted) a.muted = v.muted;
    if (a.readyState > 0 && (force || Math.abs(a.currentTime - v.currentTime) > DRIFT)) a.currentTime = v.currentTime;
  }
  function play_voice() {
    const v = video.current;
    const a = voice.current;
    if (!v || !a || v.paused || v.ended) return;
    align(true);
    void a.play().catch(() => undefined);
  }

  useEffect(() => {
    set_voice_failed(false);
  }, [voice_id]);

  const src = `./demo/voces/${voice_id}.mp3`;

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
        onPlay={() => {
          set_ended(false);
          play_voice();
        }}
        onPlaying={play_voice}
        onPause={() => voice.current?.pause()}
        onWaiting={() => voice.current?.pause()}
        onSeeking={() => align(true)}
        onSeeked={() => {
          align(true);
          play_voice();
        }}
        onTimeUpdate={() => align()}
        onRateChange={() => align()}
        onVolumeChange={() => align()}
        onEnded={() => {
          voice.current?.pause();
          set_ended(true);
        }}
      >
        <source src="./demo/partida_base.mp4" type="video/mp4" />
        <source src="./demo/partida_base.webm" type="video/webm" />
        <track kind="captions" src="./demo/partida.es.vtt" srcLang="es" label="Español" />
        Su navegador no reproduce vídeo. Descargue la partida de demostración desde ./demo/partida_base.mp4.
      </video>
      <audio
        ref={voice}
        data-testid="home-demo-voz-audio"
        src={src}
        preload="auto"
        hidden
        onLoadedMetadata={() => {
          align(true);
          play_voice();
        }}
        onCanPlay={play_voice}
        onError={() => set_voice_failed(true)}
      />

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

      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-radar-300">
        <label htmlFor="home-demo-voz" className="font-bold uppercase tracking-wider">
          Voz del narrador
        </label>
        <select
          id="home-demo-voz"
          data-testid="home-demo-voz"
          className="min-h-9 rounded border border-radar-600 bg-radar-900 px-2 py-1 text-radar-300"
          value={voice_id}
          onChange={(e) => {
            set_voice_id(e.target.value);
            try {
              localStorage.setItem(demo_voice_storage_key, e.target.value);
            } catch {
              /* sin almacenamiento */
            }
          }}
        >
          {countries.map((c) => (
            <optgroup key={c} label={c}>
              {demo_voices
                .filter((v) => v.country === c)
                .map((v) => (
                  <option key={v.id} value={v.id}>
                    {demo_voice_label(v)}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
        {voice_failed && (
          <span data-testid="home-demo-voz-aviso" role="status" className="text-amber-400">
            No se pudo cargar esta voz: el video sigue con música y efectos.
          </span>
        )}
      </div>
    </div>
  );
}
