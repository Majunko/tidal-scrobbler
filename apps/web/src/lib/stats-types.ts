export interface RemoteStats {
  /** Number of items currently on the playlist. */
  playlist: number | null;
  /** Items the cleanup would remove (listened or duplicated). */
  toRemove: number | null;
  /** Import items waiting for a human decision (always fresh). */
  review: number;
  /** ISO timestamp of the last successful playlist refresh. */
  updatedAt: string | null;
  /** True when the refresh was skipped because of the rate limit. */
  throttled: boolean;
}
