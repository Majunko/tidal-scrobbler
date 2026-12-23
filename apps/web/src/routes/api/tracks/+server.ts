import { createHash } from 'node:crypto';
import { HISTORY_UPDATED_AT_KEY } from '@tidal/core';
import { historyVersion, type HistoryPayload } from '../../../lib/history';
import { loadWebConfig } from '../../../lib/server/config';
import { getDemoContext, getLiveStorage } from '../../../lib/server/database';
import type { RequestHandler } from './$types';

/**
 * The whole listening history with its details, newest first. The browser
 * downloads it once and searches locally; `version`/ETag make reloads a 304
 * until a new listen is imported.
 */
export const GET: RequestHandler = async ({ request }) => {
  const config = loadWebConfig();
  const storage = config.demoMode ? (await getDemoContext()).storage : await getLiveStorage();
  const [tracks, storedUpdatedAt] = await Promise.all([
    storage.getTrackHistory(),
    storage.getConfig(HISTORY_UPDATED_AT_KEY),
  ]);
  const version = historyVersion(tracks);
  // Older databases have no import timestamp yet: the newest track date is the
  // latest visible change to the history.
  const updatedAt = storedUpdatedAt ?? tracks[0]?.date ?? null;
  const etag = `"${createHash('sha256').update(version).digest('hex').slice(0, 20)}"`;

  const headers = {
    'cache-control': 'private, no-cache',
    etag,
  };

  const sent = request.headers.get('if-none-match');
  const matches =
    sent !== null &&
    sent
      .split(',')
      .some((candidate) => candidate.trim() === etag || candidate.trim() === `W/${etag}`);
  if (matches) return new Response(null, { status: 304, headers });

  const payload: HistoryPayload = { version, updatedAt, tracks };
  return new Response(JSON.stringify(payload), {
    headers: {
      ...headers,
      'content-type': 'application/json; charset=utf-8',
    },
  });
};
