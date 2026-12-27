import { useEffect, useState } from 'react';
import type { music_control } from '../hooks/use_music';
import { music_is_muted, music_on_mute_change } from '../services/music_engine';

export default function MusicPlayer({ music }: { music: music_control }) {
  const [muted, set_muted] = useState(music_is_muted);
  useEffect(() => music_on_mute_change(set_muted), []);
  return (
    <section data-testid="music-player" data-playing={music.playing ? 'true' : 'false'} data-muted={muted ? 'true' : 'false'} data-track={music.track.id} className="panel text-xs">
      <div className="panel-title flex items-center justify-between">
        <span>Banda sonora</span>
        <span data-testid="music-now-playing" className="normal-case tracking-normal text-radar-300">
          {music.playing ? '♪ ' : ''}
          {music.track.title} · {music.track.style}
        </span>
      </div>

      <div className="space-y-2 p-3">
        <div className="flex gap-2">
          <button type="button" data-testid="music-toggle" aria-pressed={music.enabled} className="btn flex-1 px-2 py-1" onClick={music.toggle}>
            {music.enabled ? '⏸ Pausar' : '▶ Reproducir'}
          </button>
          <button type="button" data-testid="music-next" className="btn px-2 py-1" onClick={music.next} aria-label="Siguiente canción">
            ⏭ Siguiente
          </button>
        </div>

        <ol className="space-y-1">
          {music.tracks.map((t, index) => (
            <li key={t.id}>
              <button
                type="button"
                data-testid={`music-track-${t.id}`}
                aria-pressed={music.track.id === t.id}
                onClick={() => music.select(t.id)}
                className={`flex w-full items-center justify-between rounded border px-2 py-1 text-left ${
                  music.track.id === t.id ? 'border-amber-400 text-amber-400' : 'border-radar-600 hover:bg-radar-700/50'
                }`}
              >
                <span>
                  {index + 1}. {t.title}
                </span>
                <span className="text-radar-400">{t.style}</span>
              </button>
            </li>
          ))}
        </ol>

        <label className="flex items-center gap-2 text-radar-400">
          Volumen
          <input
            type="range"
            data-testid="music-volume"
            aria-label="Volumen de la música"
            min={0}
            max={1}
            step={0.05}
            value={music.volume}
            onChange={(e) => music.set_volume(Number(e.target.value))}
            className="flex-1 accent-green-500"
          />
        </label>
      </div>
    </section>
  );
}
