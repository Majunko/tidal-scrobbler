import type { RequestHandler } from './$types';
import { loadWebConfig } from '../../lib/server/config';
import { getLiveStorage } from '../../lib/server/database';

/** Collapse bursts so a public health endpoint cannot hammer the database. */
const CACHE_MS = 2000;
let cached: { at: number; ok: boolean } | null = null;

/** Liveness + database check for Docker/monitoring. Never includes secrets. */
export const GET: RequestHandler = async () => {
  const config = loadWebConfig();

  if (!config.demoMode) {
    const now = Date.now();
    if (!cached || now - cached.at >= CACHE_MS) {
      let ok = false;
      try {
        const storage = await getLiveStorage();
        await storage.getConfig('__healthz__');
        ok = true;
      } catch (error) {
        console.error('Health check failed:', (error as Error).message);
      }
      cached = { at: now, ok };
    }

    if (!cached.ok) {
      return new Response('database unavailable\n', {
        status: 503,
        headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' },
      });
    }
  }

  return new Response('ok', {
    status: 200,
    headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' },
  });
};
