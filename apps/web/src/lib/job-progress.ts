import type { JobView } from './job-types';

/**
 * Progress percentage for the bar.
 *
 * `null` means "indeterminate". A finished job must never be indeterminate:
 * `total` is 0 when there was nothing to remove, and the old truthiness check
 * left the bar pulsing forever after "Finished".
 */
export const jobPercent = (job: JobView | null): number | null => {
  if (!job) return null;
  if (job.status !== 'running') return 100;
  if (job.total === 0) return 100;
  if (job.total === null) return null;
  return Math.min(100, Math.round((job.done / job.total) * 100));
};
