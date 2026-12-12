export type JobStatus = 'running' | 'done' | 'error';
export type JobKind = 'cleanup' | 'import';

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
  listened: number;
  duplicates: number;
  removed: number;
  survivors: number;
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
  result: CleanupJobResult | ImportJobResult | null;
}
