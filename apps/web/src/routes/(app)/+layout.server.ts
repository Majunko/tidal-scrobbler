import { hasStoredPassword } from '../../lib/server/account';
import { loadWebConfig } from '../../lib/server/config';
import { getDemoContext, getLiveStorage } from '../../lib/server/database';
import { countReviewQueue } from '../../lib/server/review';

export const load = async () => {
  const config = loadWebConfig();
  const storage = config.demoMode ? (await getDemoContext()).storage : await getLiveStorage();

  return {
    mode: config.demoMode ? ('demo' as const) : ('live' as const),
    // The demo has no login; otherwise the password may come from the env or
    // from the hash created on /first-run, and either one means "offer logout".
    authEnabled:
      !config.demoMode && (Boolean(config.authPassword) || (await hasStoredPassword(storage))),
    reviewCount: await countReviewQueue(storage),
  };
};
