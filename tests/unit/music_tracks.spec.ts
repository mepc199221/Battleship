import { expect, test } from '@playwright/test';
import { max_music_tracks, music_tracks, type synth_track } from '../../src/data/music_tracks';

const synth_tracks = music_tracks.filter((t): t is synth_track => t.kind === 'synth');

test.describe('banda sonora · datos de las pistas', () => {
  test('hay exactamente 3 pistas, con id y título únicos', () => {
    expect(max_music_tracks).toBe(3);
    expect(music_tracks).toHaveLength(3);
    expect(new Set(music_tracks.map((t) => t.id)).size).toBe(3);
    expect(new Set(music_tracks.map((t) => t.title)).size).toBe(3);
    for (const t of music_tracks) {
      expect(t.title.length).toBeGreaterThan(2);
      expect(t.style.length).toBeGreaterThan(2);
    }
  });

  for (const track of synth_tracks) {
    test(`"${track.title}" tiene patrones válidos de 16 pasos`, () => {
      for (const pattern of [track.kick, track.snare, track.hat, track.bass, track.chords]) {
        expect(pattern).toMatch(/^[x.]{16}$/);
      }
      expect(track.bpm).toBeGreaterThanOrEqual(60);
      expect(track.bpm).toBeLessThanOrEqual(180);
      expect(track.progression.length).toBeGreaterThan(0);
      expect(track.bass_len).toBeGreaterThanOrEqual(1);
      expect(track.chord_len).toBeGreaterThanOrEqual(1);
      expect(track.root).toBeGreaterThanOrEqual(28);
      expect(track.root).toBeLessThanOrEqual(52);
    });

    test(`"${track.title}": la melodía solo usa notas definidas`, () => {
      if (!track.arp) return;
      expect(track.arp).toMatch(/^[0-9.]{16}$/);
      const notes = track.arp_notes ?? [];
      expect(notes.length).toBeGreaterThan(0);
      for (const symbol of track.arp) if (symbol !== '.') expect(notes[Number(symbol)]).toBeDefined();
    });
  }

  test('los estilos son variados (no son tres versiones de lo mismo)', () => {
    expect(new Set(synth_tracks.map((t) => t.chord_kind)).size).toBe(3);
    expect(new Set(synth_tracks.map((t) => t.bpm)).size).toBe(3);
  });
});
