import { describe, expect, it } from 'vitest';
import {
  buildDemoDataset,
  compareSongsAlreadyListened,
  findDuplicateTracks,
  normalize,
  titleNormalize,
} from '../src/index.js';

describe('buildDemoDataset', () => {
  it('is deterministic', () => {
    expect(buildDemoDataset()).toEqual(buildDemoDataset());
  });

  it('generates 300 listening-history tracks', () => {
    expect(buildDemoDataset().tracks).toHaveLength(300);
  });

  it('generates tracks with unique normalized keys', () => {
    const keys = new Set(
      buildDemoDataset().tracks.map(
        (track) => `${normalize(track.artist)}|${titleNormalize(track.name)}`,
      ),
    );
    expect(keys.size).toBe(300);
  });

  it('generates a 120-item playlist', () => {
    expect(buildDemoDataset().playlist).toHaveLength(120);
  });

  it('uses ascending dates', () => {
    const dates = buildDemoDataset().tracks.map((track) => String(track.date));
    expect(dates).toEqual([...dates].sort());
  });

  it('includes 12 review items with scored candidates', () => {
    const { review } = buildDemoDataset();
    expect(review).toHaveLength(12);
    for (const item of review) {
      expect(item.candidates).toHaveLength(3);
      expect(item.candidates.some((candidate) => candidate.titleOk && candidate.artistOk)).toBe(
        true,
      );
      expect(item.candidates.some((candidate) => !candidate.artistOk)).toBe(true);
    }
  });

  it('includes the deliberate matching edge cases', () => {
    const { playlist } = buildDemoDataset();
    expect(playlist.some((track) => track.name === 'Uvall')).toBe(true);
    expect(playlist.some((track) => track.name === 'Strobe (Radio Edit)')).toBe(true);
    expect(playlist.some((track) => track.artist.endsWith(', Guest'))).toBe(true);
  });

  it('seeds onboarding config and a cursor', () => {
    const { config, cursors } = buildDemoDataset();
    expect(config.onboarding_done).toBe('true');
    expect(config.playlist_id).toBe('demo-playlist');
    expect(cursors).toHaveLength(1);
    expect(cursors[0]?.source).toBe('listenbrainz');
  });
});

describe('demo dataset + matching (integration)', () => {
  it('marks the 88 listened tracks plus 2 duplicates as already listened', () => {
    const { tracks, playlist } = buildDemoDataset();
    const listened = compareSongsAlreadyListened(playlist, tracks);
    expect(listened).toHaveLength(90);
  });

  it('leaves the 30 unlisted tracks alone', () => {
    const { tracks, playlist } = buildDemoDataset();
    const listened = compareSongsAlreadyListened(playlist, tracks);
    const listenedIds = new Set(listened.map((track) => track.id));
    const survivors = playlist.filter((track) => !listenedIds.has(track.id));
    expect(survivors).toHaveLength(30);
    expect(survivors.every((track) => track.artist === 'Demo Collective')).toBe(true);
  });

  it('finds exactly the 2 duplicated playlist entries', () => {
    const { playlist } = buildDemoDataset();
    expect(findDuplicateTracks(playlist)).toHaveLength(2);
  });
});
