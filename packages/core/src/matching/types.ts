/**
 * Minimal shape shared by Tidal playlist items, scrobble rows and candidate
 * tracks. Only `name` is required so the same helpers work across the CLI, the
 * web app and the demo fixtures.
 */
export interface TrackLike {
  name: string;
  artist?: string | string[] | null;
  album?: string | null;
  date?: string | null;
  id?: string | number;
  itemId?: string | null;
  [key: string]: unknown;
}
