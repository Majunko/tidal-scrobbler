/** A parsed "Name - Artist" line (from a Beatport list or a pasted one). */
export interface ParsedTrackLine {
  name: string;
  artist: string;
  line: string;
}

/**
 * Parse a "Name - Artist" line, cutting at the LAST " - " so names containing
 * a dash stay intact.
 */
export const parseTrackLine = (line?: string | null): ParsedTrackLine | null => {
  const trimmed = String(line ?? '').trim();
  if (!trimmed) return null;

  const splitIndex = trimmed.lastIndexOf(' - ');
  if (splitIndex === -1) return null;

  const name = trimmed.slice(0, splitIndex).trim();
  const artist = trimmed.slice(splitIndex + 3).trim();
  if (!name || !artist) return null;

  return { name, artist, line: trimmed };
};
