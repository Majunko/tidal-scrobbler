import { randomUUID } from 'node:crypto';
import {
  beatportLine,
  beatportTrackKey,
  chunkArray,
  classifyLines,
  dedupeBeatportTracks,
  filterBeatportTracks,
  genreIdFromUrl,
  importHistory,
  joinArtists,
  normalizeArtist,
  normalizeTitleKey,
  planCleanup,
  sortArtistString,
  type BeatportClient,
  type BeatportTrack,
  type ClassifiedLine,
  type HistorySourceConfig,
  type ParsedTrackLine,
  type PlaylistSong,
  type Storage,
  type TidalPort,
  type TrackDetails,
} from '@tidal/core';
import type { BeatportJobResult, BeatportTrackDetail, CleanupTrackDetail } from '../job-types';
import { dismissListenedReviewItems, findTracksAlreadyQueued } from './review';
import { dashboardStats } from './stats';

export type JobKind = 'cleanup' | 'import' | 'beatport';
export type JobStatus = 'running' | 'done' | 'error';

export type JobPhase =
  | 'starting'
  | 'fetching'
  | 'import'
  | 'searching'
  | 'playlist'
  | 'matching'
  | 'removing'
  | 'done';

export interface CleanupJobResult {
  fetched: number;
  inserted: number;
  /** False when the history fetch failed and the cursor was left unchanged. */
  historyComplete: boolean | null;
  listened: number;
  duplicates: number;
  removed: number;
  survivors: number;
  /** Review items dropped because the user has listened to the track. */
  reviewDismissed: number;
}

export interface ImportJobResult {
  total: number;
  imported: number;
  review: number;
  notfound: number;
  added: number;
  alreadyPresent: number;
  /** Lines skipped because the track already sits in the review queue. */
  alreadyInReview: number;
}

export type JobResult = CleanupJobResult | ImportJobResult | BeatportJobResult;

export interface JobSnapshot {
  id: string;
  kind: JobKind;
  status: JobStatus;
  phase: JobPhase;
  done: number;
  total: number | null;
  message: string;
  startedAt: string;
  finishedAt: string | null;
  error: string | null;
  result: JobResult | null;
}

interface JobContext {
  update: (patch: Partial<Omit<JobSnapshot, 'id' | 'kind'>>) => void;
}

const MAX_JOBS = 20;
const REMOVE_BATCH_SIZE = 20;
const MAX_TRACK_DETAILS = 500;
const jobs = new Map<string, JobSnapshot>();
const listeners = new Map<string, Set<(snapshot: JobSnapshot) => void>>();
let activeJobId: string | null = null;

const update = (id: string, patch: Partial<Omit<JobSnapshot, 'id' | 'kind'>>): void => {
  const current = jobs.get(id);
  if (!current) return;
  const next = { ...current, ...patch };
  jobs.set(id, next);
  for (const listener of listeners.get(id) ?? []) listener(next);
};

const remember = (snapshot: JobSnapshot): void => {
  jobs.set(snapshot.id, snapshot);
  while (jobs.size > MAX_JOBS) {
    const oldest = jobs.keys().next().value;
    if (!oldest) break;
    jobs.delete(oldest);
    listeners.delete(oldest);
  }
};

export const getJobSnapshot = (id: string): JobSnapshot | null => jobs.get(id) ?? null;

export const getActiveJobSnapshot = (): JobSnapshot | null =>
  activeJobId ? (jobs.get(activeJobId) ?? null) : null;

/** Subscribe to updates. The listener is only called on future changes. */
export const subscribeJob = (
  id: string,
  listener: (snapshot: JobSnapshot) => void,
): (() => void) => {
  let group = listeners.get(id);
  if (!group) {
    group = new Set();
    listeners.set(id, group);
  }
  group.add(listener);
  return () => {
    group?.delete(listener);
  };
};

/**
 * Turn a raw Tidal failure into something actionable. A missing refresh token
 * means the stored session died (for example, an older build dropped it on
 * refresh), and no retry helps until the user reconnects.
 */
const describeJobError = (error: unknown): string => {
  const message = error instanceof Error ? error.message : String(error);
  if (message === 'no refresh token available') {
    return 'Tidal session expired. Reconnect your Tidal account in Setup, then run the job again.';
  }
  return message;
};

const startJob = (
  kind: JobKind,
  runner: (context: JobContext) => Promise<JobResult>,
): JobSnapshot => {
  const running = getActiveJobSnapshot();
  if (running?.status === 'running') return running;

  const snapshot: JobSnapshot = {
    id: randomUUID(),
    kind,
    status: 'running',
    phase: 'starting',
    done: 0,
    total: null,
    message: 'Starting…',
    startedAt: new Date().toISOString(),
    finishedAt: null,
    error: null,
    result: null,
  };

  remember(snapshot);
  activeJobId = snapshot.id;

  const context: JobContext = { update: (patch) => update(snapshot.id, patch) };

  void (async () => {
    try {
      const result = await runner(context);
      update(snapshot.id, {
        status: 'done',
        phase: 'done',
        message: 'Finished',
        finishedAt: new Date().toISOString(),
        result,
      });
    } catch (error) {
      update(snapshot.id, {
        status: 'error',
        phase: 'done',
        error: describeJobError(error),
        message: 'Job failed',
        finishedAt: new Date().toISOString(),
      });
    } finally {
      activeJobId = null;
      dashboardStats.invalidate();
    }
  })();

  return snapshot;
};

/**
 * Resolve playlist positions to `{ name, artist }`. Shared by cleanup (to match
 * the history) and the Beatport import (to skip tracks already on the list).
 */
const loadPlaylistSongs = async (tidal: TidalPort, playlistId: string): Promise<PlaylistSong[]> => {
  const items = await tidal.getPlaylistItems(playlistId);
  const details = await tidal.getTracks([...new Set(items.map((item) => item.id))]);
  const byId = new Map(details.map((track) => [track.id, track]));

  return items.map((item) => {
    const detail = byId.get(item.id);
    return {
      id: item.id,
      itemId: item.itemId,
      name: detail?.fullTitle ?? '',
      artist: detail ? joinArtists(detail.artists) : '',
    };
  });
};

export interface StartCleanupOptions {
  storage: Storage;
  tidal: TidalPort;
  playlistId: string;
  /** Skip the import step (the demo already has history). */
  history?: HistorySourceConfig | null;
}

/**
 * Import new listens, then remove listened tracks and duplicates.
 */
export const startCleanup = (options: StartCleanupOptions): JobSnapshot =>
  startJob('cleanup', async ({ update: set }) => {
    const { storage, tidal, playlistId, history } = options;
    let fetched = 0;
    let inserted = 0;
    /** null = no history source configured for this run. */
    let historyComplete: boolean | null = null;

    if (history) {
      set({ phase: 'import', message: 'Importing new listens…', done: 0, total: null });
      const imported = await importHistory({
        storage,
        config: history,
        onLog: (message) => set({ message }),
        onPage: (page, total) =>
          set({ phase: 'import', done: page, total, message: `Fetching page ${page}/${total}` }),
      });
      fetched = imported.fetched;
      inserted = imported.inserted;
      historyComplete = imported.complete;
    }

    set({ phase: 'playlist', message: 'Fetching playlist…', done: 0, total: null });
    const playlist = await loadPlaylistSongs(tidal, playlistId);
    set({ total: playlist.length, message: `Playlist: ${playlist.length} item(s)` });
    set({ done: playlist.length, message: 'Playlist loaded' });

    const stored = await storage.getTracks();
    const library = stored.map((track) => ({
      name: track.name,
      artist: sortArtistString(track.artist),
    }));

    set({ phase: 'matching', message: 'Matching against your history…' });
    const reviewDismissed = await dismissListenedReviewItems(storage, library);
    const plan = planCleanup(playlist, library);

    // Group removed positions by track so the UI can show one row per song,
    // with the flags the user asked for: listened, duplicate, or both.
    const listenedSet = new Set(plan.listened);
    const duplicateSet = new Set(plan.duplicates);
    const grouped = new Map<string, CleanupTrackDetail>();
    for (const song of plan.toRemove) {
      const key = `${normalizeTitleKey(song.name)}|${normalizeArtist(song.artist)}`;
      const listened = listenedSet.has(song);
      const duplicate = duplicateSet.has(song);
      const existing = grouped.get(key);
      if (existing) {
        existing.listened = existing.listened || listened;
        existing.duplicate = existing.duplicate || duplicate;
        existing.removedCount += 1;
      } else {
        grouped.set(key, {
          name: song.name,
          artist: song.artist,
          listened,
          duplicate,
          removedCount: 1,
        });
      }
    }
    const allTracks = [...grouped.values()].sort(
      (a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) ||
        a.artist.localeCompare(b.artist, undefined, { sensitivity: 'base' }),
    );
    const tracks = allTracks.slice(0, MAX_TRACK_DETAILS);

    set({
      phase: 'removing',
      done: 0,
      total: plan.toRemove.length,
      message: `${plan.toRemove.length} item(s) to remove`,
    });

    let removed = 0;
    for (const batch of chunkArray(plan.toRemove, REMOVE_BATCH_SIZE)) {
      await tidal.removeFromPlaylist(
        playlistId,
        batch.map((song) => ({ id: song.id, itemId: song.itemId })),
      );
      removed += batch.length;
      set({ done: removed, message: `Removed ${removed}/${plan.toRemove.length}` });
    }

    return {
      fetched,
      inserted,
      historyComplete,
      listened: plan.listened.length,
      duplicates: plan.duplicates.length,
      removed,
      survivors: plan.survivors.length,
      reviewDismissed,
      tracks,
      tracksTruncated: allTracks.length > tracks.length,
    };
  });

export interface StartImportOptions {
  storage: Storage;
  tidal: TidalPort;
  playlistId: string;
  lines: ParsedTrackLine[];
}

/**
 * Search a pasted list on Tidal, store the classification, and add the
 * unambiguous matches to the playlist. Ambiguous ones land in the review queue.
 */
export const startImportList = (options: StartImportOptions): JobSnapshot =>
  startJob('import', async ({ update: set }) => {
    const { storage, tidal, playlistId, lines } = options;

    const stored = await storage.getTracks();
    const history = stored.map((track) => ({
      name: track.name,
      artist: sortArtistString(track.artist),
    }));
    const lineEntries = lines.map((line) => ({ line, name: line.name, artist: line.artist }));
    const queued = new Set(
      (await findTracksAlreadyQueued(storage, lineEntries, history)).map((entry) => entry.line),
    );
    const toClassify = lines.filter((line) => !queued.has(line));
    const alreadyInReview = lines.length - toClassify.length;

    set({
      phase: 'searching',
      message: `Searching ${toClassify.length} track(s)…`,
      done: 0,
      total: toClassify.length,
    });

    const { items } = await classifyLines({
      tidal,
      lines: toClassify,
      onProgress: (done, total, line) => set({ phase: 'searching', done, total, message: line }),
    });

    const batchId = randomUUID();
    await storage.insertImportItems(
      batchId,
      items.map((item) => ({
        line: item.line,
        status: item.status,
        tidalId: item.tidalId,
        candidates: JSON.stringify(item.candidates),
      })),
    );

    const importedLines = items.filter((item) => item.status === 'imported' && item.tidalId);
    const importedIds = [...new Set(importedLines.map((item) => String(item.tidalId)))];
    const duplicates = importedLines.length - importedIds.length;
    const existing = await tidal.getPlaylistTrackIds(playlistId);
    const toAdd = importedIds.filter((id) => !existing.has(id));

    let added = 0;
    if (toAdd.length) {
      set({
        phase: 'removing',
        message: 'Adding matches to the playlist…',
        done: 0,
        total: toAdd.length,
      });
      added = (await tidal.addToPlaylist(playlistId, toAdd)).added;
    }

    return {
      total: items.length,
      imported: importedIds.length,
      duplicates,
      review: items.filter((item) => item.status === 'review').length,
      notfound: items.filter((item) => item.status === 'notfound').length,
      added,
      alreadyPresent: importedIds.length - toAdd.length,
      alreadyInReview,
    };
  });

export interface StartBeatportOptions {
  storage: Storage;
  tidal: TidalPort;
  playlistId: string;
  beatport: BeatportClient;
  urls: string[];
}

/**
 * Extract one or more Beatport genre top-100 lists, drop what is already on the
 * playlist or in the listening history, and import the rest through the same
 * Tidal search + review queue as a pasted list.
 */
export const startBeatportJob = (options: StartBeatportOptions): JobSnapshot =>
  startJob('beatport', async ({ update: set }) => {
    const { storage, tidal, playlistId, beatport, urls } = options;

    const genres = urls
      .map((url) => ({ url, genreId: genreIdFromUrl(url) }))
      .filter((entry): entry is { url: string; genreId: number } => entry.genreId !== null);

    if (!genres.length) {
      throw new Error('No valid Beatport top-100 URL. Expected …/genre/<name>/<id>/top-100.');
    }

    const lists: BeatportTrack[][] = [];
    let failed = 0;
    for (const [index, genre] of genres.entries()) {
      set({
        phase: 'fetching',
        done: index,
        total: genres.length,
        message: `Fetching ${genre.url}…`,
      });
      try {
        const list = await beatport.fetchTopTracks(genre.genreId, 100);
        lists.push(list);
        set({
          phase: 'fetching',
          done: index + 1,
          total: genres.length,
          message: `${genre.url} · ${list.length} track(s)`,
        });
      } catch (error) {
        // One dead genre should not throw away the lists that did load.
        failed += 1;
        set({
          phase: 'fetching',
          done: index + 1,
          total: genres.length,
          message: `Skipped ${genre.url}: ${(error as Error).message}`,
        });
      }
    }

    if (!lists.length) {
      throw new Error('Could not fetch any Beatport list. Check the login and the URLs.');
    }

    const occurrences = new Map<string, number>();
    for (const list of lists) {
      for (const track of list) {
        const key = beatportTrackKey(track);
        occurrences.set(key, (occurrences.get(key) ?? 0) + 1);
      }
    }

    const { tracks, duplicates } = dedupeBeatportTracks(lists);

    set({
      phase: 'playlist',
      done: 0,
      total: null,
      message: 'Checking the playlist and your history…',
    });
    const playlist = await loadPlaylistSongs(tidal, playlistId);
    const stored = await storage.getTracks();
    const history = stored.map((track) => ({
      name: track.name,
      artist: sortArtistString(track.artist),
    }));

    set({ phase: 'matching', message: `Matching ${tracks.length} track(s)…` });
    const { onPlaylist, listened, pending } = filterBeatportTracks({
      tracks,
      history,
      playlist,
    });

    const pendingSongs = pending.map((track) => ({
      track,
      name: track.name,
      artist: track.artist.join(', '),
    }));
    const queuedTracks = new Set(
      (await findTracksAlreadyQueued(storage, pendingSongs, history)).map((entry) => entry.track),
    );
    const queuedKeys = new Set([...queuedTracks].map(beatportTrackKey));
    const toSearch = pending.filter((track) => !queuedTracks.has(track));

    let items: ClassifiedLine[] = [];
    let importedIds: string[] = [];
    let toAdd: string[] = [];
    let added = 0;
    let importedDetails: TrackDetails[] = [];

    if (toSearch.length) {
      const lines: ParsedTrackLine[] = toSearch.map((track) => {
        const line = beatportLine(track);
        return { name: track.name, artist: track.artist.join(', '), line };
      });

      set({
        phase: 'searching',
        message: `Searching ${lines.length} track(s) on Tidal…`,
        done: 0,
        total: lines.length,
      });

      const classified = await classifyLines({
        tidal,
        lines,
        onProgress: (done, total, line) => set({ phase: 'searching', done, total, message: line }),
      });
      items = classified.items;

      await storage.insertImportItems(
        randomUUID(),
        items.map((item) => ({
          line: item.line,
          status: item.status,
          tidalId: item.tidalId,
          candidates: JSON.stringify(item.candidates),
        })),
      );

      const importedLines = items.filter((item) => item.status === 'imported' && item.tidalId);
      importedIds = [...new Set(importedLines.map((item) => String(item.tidalId)))];
      const existing = await tidal.getPlaylistTrackIds(playlistId);
      toAdd = importedIds.filter((id) => !existing.has(id));

      if (toAdd.length) {
        set({
          phase: 'removing',
          message: 'Adding matches to the playlist…',
          done: 0,
          total: toAdd.length,
        });
        added = (await tidal.addToPlaylist(playlistId, toAdd)).added;
      }

      importedDetails = importedIds.length ? await tidal.getTracks(importedIds) : [];
    }

    const addedSet = new Set(toAdd);
    const onPlaylistKeys = new Set(onPlaylist.map(beatportTrackKey));
    const listenedKeys = new Set(listened.map(beatportTrackKey));
    const itemByLine = new Map(items.map((item) => [item.line, item] as const));
    const detailById = new Map(importedDetails.map((track) => [track.id, track]));

    const allTrackDetails: BeatportTrackDetail[] = tracks.map((track) => {
      const key = beatportTrackKey(track);
      const duplicate = (occurrences.get(key) ?? 1) > 1;
      let name = track.name;
      let artist = track.artist.join(', ');
      let status: BeatportTrackDetail['status'];

      if (onPlaylistKeys.has(key)) {
        status = 'onPlaylist';
      } else if (listenedKeys.has(key)) {
        status = 'listened';
      } else if (queuedKeys.has(key)) {
        status = 'alreadyInReview';
      } else {
        const item = itemByLine.get(beatportLine(track));
        if (item?.status === 'review') {
          status = 'review';
        } else if (item?.status === 'imported' && item.tidalId) {
          const id = String(item.tidalId);
          status = addedSet.has(id) ? 'added' : 'alreadyPresent';
          const detail = detailById.get(id);
          if (detail) {
            name = detail.fullTitle;
            artist = joinArtists(detail.artists);
          }
        } else {
          status = 'notfound';
        }
      }

      return { name, artist, status, duplicate };
    });
    const trackDetails = allTrackDetails.slice(0, MAX_TRACK_DETAILS);

    return {
      urls: genres.length,
      failed,
      fetched: tracks.length,
      duplicates,
      listened: listened.length,
      onPlaylist: onPlaylist.length,
      alreadyInReview: queuedTracks.size,
      pending: toSearch.length,
      imported: importedIds.length,
      review: items.filter((item) => item.status === 'review').length,
      notfound: items.filter((item) => item.status === 'notfound').length,
      added,
      alreadyPresent: importedIds.length - toAdd.length,
      tracks: trackDetails,
      tracksTruncated: allTrackDetails.length > trackDetails.length,
    };
  });
