import type { BeatportAuthOptions, BeatportToken, BeatportTokenStore } from './types.js';

export const BEATPORT_API_BASE_URL = 'https://api.beatport.com/v4';
const TOKEN_URL = `${BEATPORT_API_BASE_URL}/auth/o/token/`;
const LOGIN_URL = `${BEATPORT_API_BASE_URL}/auth/login/`;
const AUTHORIZE_URL = `${BEATPORT_API_BASE_URL}/auth/o/authorize/`;
const REDIRECT_URI = `${BEATPORT_API_BASE_URL}/auth/o/post-message/`;
const DOCS_URL = `${BEATPORT_API_BASE_URL}/docs/`;
const DEFAULT_EXPIRES_IN_SECONDS = 3600;
const TOKEN_REFRESH_MARGIN_MS = 60_000;

export const BEATPORT_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

/** Public client_id shipped with Beatport's own API docs frontend. */
const FALLBACK_CLIENT_ID = '0GIvkCltVIuPkkwSJHp6NDb3s0potTjLBQr388Dd';

const memoryTokenStore = (): BeatportTokenStore => {
  let token: BeatportToken | null = null;
  return {
    get: () => token,
    save: (next) => {
      token = next;
    },
    clear: () => {
      token = null;
    },
  };
};

/** Error carrying the HTTP status, so callers can retry a 401 once. */
export const beatportError = (message: string, status?: number): Error =>
  Object.assign(new Error(message), status === undefined ? {} : { status });

const extractCookies = (setCookieHeaders: string[]): Record<string, string> => {
  const cookies: Record<string, string> = {};
  for (const header of setCookieHeaders) {
    const match = header.match(/^([^=;]+)=([^;]*)/);
    if (match?.[1] !== undefined) cookies[match[1]] = match[2] ?? '';
  }
  return cookies;
};

const formatCookies = (cookies: Record<string, string>): string =>
  Object.entries(cookies)
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');

const setCookieHeaders = (response: Response): string[] => {
  const getSetCookie = (response.headers as Headers & { getSetCookie?: () => string[] })
    .getSetCookie;
  if (typeof getSetCookie === 'function') return getSetCookie.call(response.headers);

  const single = response.headers.get('set-cookie');
  return single ? [single] : [];
};

const scrapeClientId = async (fetchImpl: typeof fetch): Promise<string | null> => {
  const response = await fetchImpl(DOCS_URL, {
    headers: { 'User-Agent': BEATPORT_USER_AGENT, Accept: 'text/html' },
  });
  if (response.status !== 200) return null;

  const html = await response.text();
  const paths = [...html.matchAll(/src="(\/static\/btprt\/[^"]+\.js)"/g)].map((match) => match[1]);
  for (const path of paths) {
    if (!path) continue;
    const asset = await fetchImpl(`https://api.beatport.com${path}`, {
      headers: { 'User-Agent': BEATPORT_USER_AGENT },
    });
    if (asset.status !== 200) continue;
    const match = (await asset.text()).match(/API_CLIENT_ID:\s*['"]([^'"]+)['"]/);
    if (match?.[1]) return match[1];
  }
  return null;
};

const resolveClientId = async (
  explicit: string | null | undefined,
  fetchImpl: typeof fetch,
): Promise<string> => {
  if (explicit) return explicit;
  if (process.env.BEATPORT_API_CLIENT_ID) return process.env.BEATPORT_API_CLIENT_ID;

  try {
    const scraped = await scrapeClientId(fetchImpl);
    if (scraped) return scraped;
  } catch {
    // Fall through to the bundled id.
  }
  return FALLBACK_CLIENT_ID;
};

const isTokenExpired = (token: BeatportToken | null, now: number): boolean => {
  if (!token?.accessToken || !token.expiresAt) return true;
  return now >= token.expiresAt - TOKEN_REFRESH_MARGIN_MS;
};

const requestToken = async (
  options: BeatportAuthOptions,
  body: Record<string, string>,
): Promise<BeatportToken> => {
  const fetchImpl = options.fetchImpl ?? fetch;
  const clientId = await resolveClientId(options.clientId, fetchImpl);
  const response = await fetchImpl(TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
      'User-Agent': BEATPORT_USER_AGENT,
    },
    body: new URLSearchParams({ client_id: clientId, ...body }).toString(),
  });

  if (response.status >= 400) {
    throw beatportError(
      `Beatport auth failed (HTTP ${response.status}): ${await response.text()}`,
      response.status,
    );
  }

  const data = (await response.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
  };
  if (!data.access_token) throw beatportError('Beatport auth response missing access_token');

  const now = (options.now ?? Date.now)();
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? null,
    expiresAt: now + (Number(data.expires_in) || DEFAULT_EXPIRES_IN_SECONDS) * 1000,
  };
};

const loginToWebsite = async (options: BeatportAuthOptions): Promise<string> => {
  const fetchImpl = options.fetchImpl ?? fetch;
  if (!options.username || !options.password) {
    throw beatportError('Beatport username and password are required.');
  }

  const response = await fetchImpl(LOGIN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'User-Agent': BEATPORT_USER_AGENT,
    },
    body: JSON.stringify({ username: options.username, password: options.password }),
    redirect: 'manual',
  });

  if (response.status >= 400) {
    throw beatportError(
      `Beatport login failed (HTTP ${response.status}): ${await response.text()}`,
      response.status,
    );
  }

  const cookies = extractCookies(setCookieHeaders(response));
  if (!Object.keys(cookies).length) {
    throw beatportError('Beatport login succeeded but returned no session cookies.');
  }
  return formatCookies(cookies);
};

const obtainAuthorizationCode = async (
  options: BeatportAuthOptions,
  sessionCookies: string,
): Promise<string> => {
  const fetchImpl = options.fetchImpl ?? fetch;
  const clientId = await resolveClientId(options.clientId, fetchImpl);
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
  });

  const response = await fetchImpl(`${AUTHORIZE_URL}?${params.toString()}`, {
    headers: {
      'User-Agent': BEATPORT_USER_AGENT,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      Cookie: sessionCookies,
    },
    redirect: 'manual',
  });

  if (response.status !== 302) {
    throw beatportError(
      `Beatport authorization failed (HTTP ${response.status}): ${(await response.text()).slice(0, 300)}`,
      response.status,
    );
  }

  const location = String(response.headers.get('location') ?? '');
  const match = location.match(/[?&]code=([^&]+)/);
  if (!match?.[1]) {
    throw beatportError(`Beatport authorization did not return a code. Location: ${location}`);
  }
  return decodeURIComponent(match[1]);
};

/**
 * Return a usable access token:
 *
 * 1. the cached one, while it has more than a minute left;
 * 2. a refresh-token exchange;
 * 3. a full website login + authorization-code exchange.
 *
 * The resulting token is persisted through `tokenStore` so the next run can
 * reuse it. This mirrors the CLI flow; Beatport has no personal API keys.
 */
export const obtainToken = async (options: BeatportAuthOptions): Promise<BeatportToken> => {
  const store = options.tokenStore ?? memoryTokenStore();
  const now = (options.now ?? Date.now)();
  const cached = await store.get();

  if (cached?.accessToken && !isTokenExpired(cached, now)) return cached;

  if (cached?.refreshToken) {
    try {
      const refreshed = await requestToken(options, {
        grant_type: 'refresh_token',
        refresh_token: cached.refreshToken,
      });
      await store.save(refreshed);
      return refreshed;
    } catch {
      // Fall through to a full login.
    }
  }

  const cookies = await loginToWebsite(options);
  const code = await obtainAuthorizationCode(options, cookies);
  const token = await requestToken(options, {
    grant_type: 'authorization_code',
    code,
    redirect_uri: REDIRECT_URI,
    code_verifier: '',
  });
  await store.save(token);
  return token;
};

/** Forget the stored token (used after a 401 and when credentials change). */
export const clearToken = async (options: BeatportAuthOptions): Promise<void> => {
  await (options.tokenStore ?? memoryTokenStore()).clear?.();
};
