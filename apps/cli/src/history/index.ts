import { importHistory as runImport } from '@tidal/core';
import type { HistorySourceConfig, ImportHistoryResult, Storage } from '@tidal/core';
import type { CliConfig } from '../config.js';
import { sleep } from '../progress.js';

export interface ImportHistoryOptions {
  storage: Storage;
  config: CliConfig;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  onLog?: (message: string) => void;
  onProgress?: (message: string) => void;
  onPage?: (page: number, total: number) => void;
}

/** Build the core history config from the CLI environment. */
const toHistoryConfig = (config: CliConfig): HistorySourceConfig =>
  config.source === 'listenbrainz'
    ? {
        source: 'listenbrainz',
        username: config.listenbrainz?.username ?? '',
        token: config.listenbrainz?.token ?? null,
      }
    : {
        source: 'lastfm',
        username: config.lastfm?.username ?? '',
        apiKey: config.lastfm?.apiKey ?? '',
      };

export const importHistory = async ({
  storage,
  config,
  fetchImpl,
  sleepImpl = sleep,
  onLog,
  onProgress,
  onPage,
}: ImportHistoryOptions): Promise<ImportHistoryResult> =>
  runImport({
    storage,
    config: toHistoryConfig(config),
    fetchImpl,
    sleepImpl,
    onLog,
    onProgress,
    onPage,
  });
