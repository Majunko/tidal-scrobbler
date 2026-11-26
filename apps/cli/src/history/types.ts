export interface HistoryTrack {
  name: string;
  artist: string;
  album: string;
  date: string;
}

export interface FetchHistoryResult {
  tracks: HistoryTrack[];
  complete: boolean;
}

export interface HistoryFetchOptions {
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  onProgress?: (message: string) => void;
  onPage?: (page: number, total: number) => void;
}
