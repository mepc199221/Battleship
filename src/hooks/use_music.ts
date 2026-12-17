import { useCallback, useEffect, useState } from 'react';
import { music_tracks, type music_track } from '../data/music_tracks';
import { music_play, music_set_volume, music_stop } from '../services/music_engine';
import { is_music_default_on, is_test_mode } from '../services/test_mode';

const storage_key = 'battleship_musica';
const default_volume = 0.35;

interface music_prefs {
  track_id: string;
  volume: number;
  enabled: boolean;
}

function load_prefs(): music_prefs {
  const defaults: music_prefs = { track_id: music_tracks[0].id, volume: default_volume, enabled: is_music_default_on() };
  try {
    const raw = window.localStorage.getItem(storage_key);
    const saved: unknown = raw ? JSON.parse(raw) : null;
    if (typeof saved !== 'object' || saved === null) return defaults;
    const { track_id, volume, enabled } = saved as Partial<music_prefs>;
    return {
      track_id: music_tracks.some((t) => t.id === track_id) ? (track_id as string) : defaults.track_id,
      volume: typeof volume === 'number' && volume >= 0 && volume <= 1 ? volume : defaults.volume,
      // En modo de prueba la música nunca arranca sola, aunque se hubiera guardado activada.
      enabled: is_test_mode() ? defaults.enabled : typeof enabled === 'boolean' ? enabled : defaults.enabled,
    };
  } catch {
    return defaults;
  }
}

export interface music_control {
  tracks: music_track[];
  track: music_track;
  /** Está sonando ahora mismo (hay batalla en curso y la música está activada). */
  playing: boolean;
  enabled: boolean;
  volume: number;
  toggle: () => void;
  select: (id: string) => void;
  next: () => void;
  set_volume: (volume: number) => void;
}

/** Banda sonora de la batalla: suena mientras `active` sea verdadero y el jugador la tenga activada. */
export function use_music(active: boolean): music_control {
  const [prefs, set_prefs] = useState<music_prefs>(load_prefs);
  const track = music_tracks.find((t) => t.id === prefs.track_id) ?? music_tracks[0];
  const playing = active && prefs.enabled;

  useEffect(() => {
    music_set_volume(prefs.volume);
  }, [prefs.volume]);

  useEffect(() => {
    if (!playing) return;
    music_play(track);
    return () => music_stop();
  }, [playing, track]);

  useEffect(() => {
    try {
      window.localStorage.setItem(storage_key, JSON.stringify(prefs));
    } catch {
      // almacenamiento no disponible: se ignora
    }
  }, [prefs]);

  const toggle = useCallback(() => set_prefs((p) => ({ ...p, enabled: !p.enabled })), []);
  const select = useCallback((id: string) => set_prefs((p) => ({ ...p, track_id: id, enabled: true })), []);
  const next = useCallback(
    () =>
      set_prefs((p) => {
        const index = music_tracks.findIndex((t) => t.id === p.track_id);
        return { ...p, track_id: music_tracks[(index + 1) % music_tracks.length].id, enabled: true };
      }),
    [],
  );
  const set_volume = useCallback((volume: number) => set_prefs((p) => ({ ...p, volume })), []);

  return { tracks: music_tracks, track, playing, enabled: prefs.enabled, volume: prefs.volume, toggle, select, next, set_volume };
}
