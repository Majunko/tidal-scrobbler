export type JobStatus = 'running' | 'done' | 'error';
export type JobKind = 'cleanup' | 'import' | 'beatport';

export interface CleanupTrackDetail {
  name: string;
  artist: string;
  listened: boolean;
  duplicate: boolean;
  /** How many playlist positions were removed for this track. */
  removedCount: number;
}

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
  /** Removed tracks, grouped by name+artist, for the details panel. */
  tracks: CleanupTrackDetail[];
  /** True when the list was capped for transport size. */
  tracksTruncated: boolean;
}

export interface ImportJobResult {
  total: number;
  imported: number;
  /** Lines that resolved to an id already imported by another line. */
  duplicates: number;
  review: number;
  notfound: number;
  added: number;
  alreadyPresent: number;
  /** Lines skipped because the track already sits in the review queue. */
  alreadyInReview: number;
}

export type BeatportTrackStatus =
  | 'added'
  | 'alreadyPresent'
  | 'listened'
  | 'onPlaylist'
  | 'alreadyInReview'
  | 'review'
  | 'notfound';

export interface BeatportTrackDetail {
  name: string;
  artist: string;
  status: BeatportTrackStatus;
  /** True when the same track appeared in more than one Beatport list. */
  duplicate: boolean;
}

export interface BeatportJobResult {
  /** Genre lists requested. */
  urls: number;
  /** Lists that could not be fetched (the rest still ran). */
  failed: number;
  /** Unique Beatport tracks after merging the lists. */
  fetched: number;
  /** Tracks repeated across the fetched lists. */
  duplicates: number;
  /** Skipped because they are in the listening history. */
  listened: number;
  /** Skipped because they are already on the playlist. */
  onPlaylist: number;
  /** Skipped because they already have an open item in the review queue. */
  alreadyInReview: number;
  /** Tracks that went to the Tidal search. */
  pending: number;
  imported: number;
  review: number;
  notfound: number;
  added: number;
  alreadyPresent: number;
  /** Every unique Beatport track with its outcome, for the details panel. */
  tracks: BeatportTrackDetail[];
  /** True when the list was capped for transport size. */
  tracksTruncated: boolean;
}

/** Shape sent over SSE and embedded in the page data. */
export interface JobView {
  id: string;
  kind: JobKind;
  status: JobStatus;
  phase: string;
  done: number;
  total: number | null;
  message: string;
  error: string | null;
  result: CleanupJobResult | ImportJobResult | BeatportJobResult | null;
}
