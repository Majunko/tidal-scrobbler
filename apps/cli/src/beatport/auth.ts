import axios from 'axios';
import { updateEnvVariable } from '../env-file.js';

export const API_BASE_URL = 'https://api.beatport.com/v4';
const TOKEN_URL = `${API_BASE_URL}/auth/o/token/`;
const LOGIN_URL = `${API_BASE_URL}/auth/login/`;
const AUTHORIZE_URL = `${API_BASE_URL}/auth/o/authorize/`;
const REDIRECT_URI = `${API_BASE_URL}/auth/o/post-message/`;
const DOCS_URL = `${API_BASE_URL}/docs/`;
const DEFAULT_EXPIRES_IN_SECONDS = 3600;

export const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

// Public client_id shipped with Beatport's own API docs frontend.
const FALLBACK_CLIENT_ID = '0GIvkCltVIuPkkwSJHp6NDb3s0potTjLBQr388Dd';

export interface BeatportToken {
  access_token: string;
  refresh_token: string | null;
  expires_at: number | null;
}

const extractCookies = (setCookieHeaders?: string[]): Record<string, string> => {
  const cookies: Record<string, string> = {};
  for (const header of setCookieHeaders ?? []) {
    const match = header.match(/^([^=;]+)=([^;]*)/);
    if (match?.[1] !== undefined) cookies[match[1]] = match[2] ?? '';
  }
  return cookies;
};

const formatCookies = (cookies: Record<string, string>): string =>
  Object.entries(cookies)
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');

const scrapeClientId = async (): Promise<string | null> => {
  const response = await axios.get(DOCS_URL, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
    validateStatus: () => true,
  });
  if (response.status !== 200) return null;

  const paths = [...String(response.data).matchAll(/src="(\/static\/btprt\/[^"]+\.js)"/g)].map(
    (match) => match[1],
  );
  for (const path of paths) {
    if (!path) continue;
    const asset = await axios.get(`https://api.beatport.com${path}`, {
      headers: { 'User-Agent': USER_AGENT },
      validateStatus: () => true,
    });
    if (asset.status !== 200) continue;
    const match = String(asset.data).match(/API_CLIENT_ID:\s*['"]([^'"]+)['"]/);
    if (match?.[1]) return match[1];
  }
  return null;
};

const resolveClientId = async (): Promise<string> => {
  if (process.env.BEATPORT_API_CLIENT_ID) return process.env.BEATPORT_API_CLIENT_ID;
  try {
    const scraped = await scrapeClientId();
    if (scraped) return scraped;
  } catch {
    // fall through to the bundled id
  }
  return FALLBACK_CLIENT_ID;
};

const loadCachedToken = (): BeatportToken | null => {
  const accessToken = process.env.BEATPORT_ACCESS_TOKEN;
  const refreshToken = process.env.BEATPORT_REFRESH_TOKEN;
  if (!accessToken && !refreshToken) return null;
  return {
    access_token: accessToken || '',
    refresh_token: refreshToken || null,
    expires_at: process.env.BEATPORT_TOKEN_EXPIRES_AT
      ? Number(process.env.BEATPORT_TOKEN_EXPIRES_AT)
      : null,
  };
};

const persist = (values: Record<string, string>): void => {
  for (const [key, value] of Object.entries(values)) {
    updateEnvVariable(key, value);
    process.env[key] = value;
  }
};

const saveToken = (token: BeatportToken): BeatportToken => {
  persist({
    BEATPORT_ACCESS_TOKEN: token.access_token,
    BEATPORT_REFRESH_TOKEN: token.refresh_token ?? '',
    BEATPORT_TOKEN_EXPIRES_AT: String(token.expires_at),
  });
  return token;
};

export const clearCachedToken = (): void => {
  persist({
    BEATPORT_ACCESS_TOKEN: '',
    BEATPORT_REFRESH_TOKEN: '',
    BEATPORT_TOKEN_EXPIRES_AT: '',
  });
};

const isTokenExpired = (token: BeatportToken | null): boolean => {
  if (!token?.access_token || !token.expires_at) return true;
  return Date.now() >= token.expires_at - 60_000;
};

const requestToken = async (bodyParams: Record<string, string>): Promise<BeatportToken> => {
  const clientId = await resolveClientId();
  const body = new URLSearchParams({ client_id: clientId, ...bodyParams });

  const response = await axios.post(TOKEN_URL, body.toString(), {
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
      'User-Agent': USER_AGENT,
    },
    validateStatus: () => true,
  });

  if (response.status >= 400) {
    const detail =
      typeof response.data === 'object' ? JSON.stringify(response.data) : String(response.data);
    throw new Error(`Beatport auth failed (HTTP ${response.status}): ${detail}`);
  }

  const data = response.data as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
  };
  if (!data.access_token) throw new Error('Beatport auth response missing access_token');

  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token ?? null,
    expires_at: Date.now() + (Number(data.expires_in) || DEFAULT_EXPIRES_IN_SECONDS) * 1000,
  };
};

const loginToWebsite = async (): Promise<string> => {
  const username = process.env.BEATPORT_USERNAME;
  const password = process.env.BEATPORT_PASSWORD;
  if (!username || !password) {
    throw new Error('Set BEATPORT_USERNAME and BEATPORT_PASSWORD in your .env file.');
  }

  const response = await axios.post(
    LOGIN_URL,
    { username, password },
    {
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': USER_AGENT,
      },
      maxRedirects: 0,
      validateStatus: () => true,
    },
  );

  if (response.status >= 400) {
    const detail =
      typeof response.data === 'object' ? JSON.stringify(response.data) : String(response.data);
    throw new Error(`Beatport login failed (HTTP ${response.status}): ${detail}`);
  }

  const setCookie = response.headers['set-cookie'] as unknown as string[] | undefined;
  const cookies = extractCookies(setCookie);
  if (!Object.keys(cookies).length) {
    throw new Error('Beatport login succeeded but returned no session cookies.');
  }
  return formatCookies(cookies);
};

const obtainAuthorizationCode = async (sessionCookies: string): Promise<string> => {
  const clientId = await resolveClientId();
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
  });

  const response = await axios.get(`${AUTHORIZE_URL}?${params.toString()}`, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      Cookie: sessionCookies,
    },
    maxRedirects: 0,
    validateStatus: () => true,
  });

  if (response.status !== 302) {
    const snippet =
      typeof response.data === 'string'
        ? response.data.slice(0, 300)
        : JSON.stringify(response.data);
    throw new Error(`Beatport authorization failed (HTTP ${response.status}): ${snippet}`);
  }

  const location = String(response.headers.location ?? '');
  const match = location.match(/[?&]code=([^&]+)/);
  if (!match?.[1]) {
    throw new Error(`Beatport authorization did not return a code. Location: ${location}`);
  }
  return decodeURIComponent(match[1]);
};

export const obtainToken = async (): Promise<BeatportToken> => {
  const cached = loadCachedToken();
  if (cached?.access_token && !isTokenExpired(cached)) return cached;

  if (cached?.refresh_token) {
    try {
      return saveToken(
        await requestToken({ grant_type: 'refresh_token', refresh_token: cached.refresh_token }),
      );
    } catch (error) {
      console.warn(
        `Beatport token refresh failed: ${(error as Error).message}. Re-authenticating...`,
      );
    }
  }

  const cookies = await loginToWebsite();
  const code = await obtainAuthorizationCode(cookies);
  return saveToken(
    await requestToken({
      grant_type: 'authorization_code',
      code,
      redirect_uri: REDIRECT_URI,
      code_verifier: '',
    }),
  );
};
