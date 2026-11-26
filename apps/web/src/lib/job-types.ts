export type JobStatus = 'running' | 'done' | 'error';
export type JobKind = 'cleanup' | 'import';

export interface CleanupJobResult {
  fetched: number;
  inserted: number;
  listened: number;
  duplicates: number;
  removed: number;
  survivors: number;
}

export interface ImportJobResult {
  total: number;
  imported: number;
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
