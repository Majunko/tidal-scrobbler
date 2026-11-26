import { randomUUID } from 'node:crypto';
import {
  chunkArray,
  importHistory,
  joinArtists,
  planCleanup,
  sortArtistString,
  type HistorySourceConfig,
  type PlaylistSong,
  type Storage,
  type TidalPort,
} from '@tidal/core';

export type JobStatus = 'running' | 'done' | 'error';

export type JobPhase = 'starting' | 'import' | 'playlist' | 'matching' | 'removing' | 'done';

export interface JobResultSummary {
  fetched: number;
  inserted: number;
  listened: number;
  duplicates: number;
  removed: number;
  survivors: number;
}

export interface JobSnapshot {
  id: string;
  kind: 'cleanup';
  status: JobStatus;
  phase: JobPhase;
  done: number;
  total: number | null;
  message: string;
  startedAt: string;
  finishedAt: string | null;
  error: string | null;
  result: JobResultSummary | null;
}

const MAX_JOBS = 20;
const REMOVE_BATCH_SIZE = 20;
const jobs = new Map<string, JobSnapshot>();
const listeners = new Map<string, Set<(snapshot: JobSnapshot) => void>>();
let activeJobId: string | null = null;

const update = (id: string, patch: Partial<JobSnapshot>): void => {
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

export interface StartCleanupOptions {
  storage: Storage;
  tidal: TidalPort;
  playlistId: string;
  /** Skip the import step (the demo already has history). */
  history?: HistorySourceConfig | null;
}

const runJob = async (
  id: string,
  { storage, tidal, playlistId, history }: StartCleanupOptions,
): Promise<void> => {
  try {
    let fetched = 0;
    let inserted = 0;

    if (history) {
      update(id, { phase: 'import', message: 'Importing new listens…', done: 0, total: null });
      const imported = await importHistory({
        storage,
        config: history,
        onLog: (message) => update(id, { message }),
        onPage: (page, total) =>
          update(id, {
            phase: 'import',
            done: page,
            total,
            message: `Fetching page ${page}/${total}`,
          }),
      });
      fetched = imported.fetched;
      inserted = imported.inserted;
    }

    update(id, { phase: 'playlist', message: 'Fetching playlist…', done: 0, total: null });
    const items = await tidal.getPlaylistItems(playlistId);
    update(id, { total: items.length, message: `Playlist: ${items.length} item(s)` });

    const details = await tidal.getTracks([...new Set(items.map((item) => item.id))]);
    const byId = new Map(details.map((track) => [track.id, track]));
    const playlist: PlaylistSong[] = items.map((item) => {
      const detail = byId.get(item.id);
      return {
        id: item.id,
        itemId: item.itemId,
        name: detail?.fullTitle ?? '',
        artist: detail ? joinArtists(detail.artists) : '',
      };
    });
    update(id, { done: items.length, message: 'Playlist loaded' });

    const stored = await storage.getTracks();
    const library = stored.map((track) => ({
      name: track.name,
      artist: sortArtistString(track.artist),
    }));

    update(id, { phase: 'matching', message: 'Matching against your history…' });
    const plan = planCleanup(playlist, library);

    update(id, {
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
      update(id, { done: removed, message: `Removed ${removed}/${plan.toRemove.length}` });
    }

    update(id, {
      status: 'done',
      phase: 'done',
      done: removed,
      message: 'Playlist cleaned',
      finishedAt: new Date().toISOString(),
      result: {
        fetched,
        inserted,
        listened: plan.listened.length,
        duplicates: plan.duplicates.length,
        removed,
        survivors: plan.survivors.length,
      },
    });
  } catch (error) {
    update(id, {
      status: 'error',
      phase: 'done',
      error: (error as Error).message,
      message: 'Job failed',
      finishedAt: new Date().toISOString(),
    });
  } finally {
    activeJobId = null;
  }
};

/**
 * Start a cleanup job, or return the one already running.
 *
 * The job runs in-process: adapter-node keeps the server alive, so there is no
 * timeout to fight and no queue to operate.
 */
export const startCleanup = (options: StartCleanupOptions): JobSnapshot => {
  const running = getActiveJobSnapshot();
  if (running?.status === 'running') return running;

  const snapshot: JobSnapshot = {
    id: randomUUID(),
    kind: 'cleanup',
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
  void runJob(snapshot.id, options);
  return snapshot;
};
