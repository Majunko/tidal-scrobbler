export interface BeatportTrack {
  name: string;
  /** One or more artists, already normalized (duplicates removed). */
  artist: string[];
}

export interface BeatportToken {
  accessToken: string;
  refreshToken: string | null;
  /** Epoch milliseconds, or null when the API did not report `expires_in`. */
  expiresAt: number | null;
}

/** Where the long-lived (refresh) token is persisted between runs. */
export interface BeatportTokenStore {
  get: () => BeatportToken | null | Promise<BeatportToken | null>;
  save: (token: BeatportToken) => void | Promise<void>;
  clear?: () => void | Promise<void>;
}

export interface BeatportAuthOptions {
  username: string;
  password: string;
  /** Public client id; falls back to BEATPORT_API_CLIENT_ID, then scraping. */
  clientId?: string | null;
  tokenStore?: BeatportTokenStore;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

export interface BeatportClientOptions extends BeatportAuthOptions {
  tokenStore?: BeatportTokenStore;
}
