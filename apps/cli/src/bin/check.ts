import { createStorage } from '@tidal/core';
import { loadConfig } from '../config.js';

const mask = (value: string | undefined | null): string =>
  value ? `${value.slice(0, 4)}…${value.slice(-2)}` : '(not set)';

const describeDatabase = (value: string): string => {
  try {
    const url = new URL(value);
    return `${url.hostname}:${url.port || '5432'}${url.pathname}`;
  } catch {
    return '(configured)';
  }
};

const main = async (): Promise<void> => {
  const config = loadConfig();
  console.log('Configuration OK\n');
  console.log(`  backend         : ${config.dbBackend}`);
  console.log(
    `  database        : ${
      config.dbBackend === 'sqlite'
        ? config.databasePath
        : config.databaseUrl
          ? describeDatabase(config.databaseUrl)
          : '(missing)'
    }`,
  );
  console.log(`  playlist        : ${config.playlistId}`);
  console.log(`  redirect URI    : ${config.redirectUri}`);
  console.log(`  history source  : ${config.source}`);
  console.log(`  tidal client id : ${mask(config.tidal.clientId)}`);
  console.log(`  tidal secret    : ${mask(config.tidal.clientSecret)}`);
  console.log(`  country / locale: ${config.tidal.countryCode} / ${config.tidal.locale}`);
  console.log(`  beatport        : ${config.beatport ? 'configured' : 'not configured'}`);

  const storage = createStorage({
    backend: config.dbBackend,
    sqlitePath: config.databasePath,
    databaseUrl: config.databaseUrl,
    ssl: config.databaseSsl,
  });

  try {
    await storage.connect();
    await storage.ensureSchema();
    await storage.getConfig('__check__');
    console.log('\nDatabase reachable.');
  } finally {
    await storage.close();
  }
};

main().catch((error) => {
  console.error((error as Error).message);
  process.exitCode = 1;
});
