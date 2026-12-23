/**
 * Only same-origin relative paths are valid post-login destinations.
 *
 * Parsing with `new URL()` (instead of just checking `startsWith('/')`) is
 * what blocks open redirects: the URL parser treats a backslash as a slash for
 * http(s) URLs, so `/\evil.example` resolves to another origin. Control
 * characters and protocol-relative paths are rejected as well.
 */
export const safeNextPath = (value: string | null | undefined): string => {
  const next = value ?? '/';
  if (!next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return '/';
  if ([...next].some((char) => (char.codePointAt(0) ?? 0x20) < 0x20 || char === '\u007f')) {
    return '/';
  }

  try {
    const base = 'http://internal.invalid';
    const parsed = new URL(next, base);
    if (parsed.origin !== base) return '/';
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return '/';
  }
};
