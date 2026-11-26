import { loadConfig } from '../config.js';

const mask = (value: string | undefined | null): string =>
  value ? `${value.slice(0, 4)}…${value.slice(-2)}` : '(not set)';

const main = (): void => {
  const config = loadConfig();
  console.log('Configuration OK\n');
  console.log(`  database        : ${config.databasePath}`);
  console.log(`  playlist        : ${config.playlistId}`);
  console.log(`  redirect URI    : ${config.redirectUri}`);
  console.log(`  history source  : ${config.source}`);
  console.log(`  tidal client id : ${mask(config.tidal.clientId)}`);
  console.log(`  tidal secret    : ${mask(config.tidal.clientSecret)}`);
  console.log(`  country / locale: ${config.tidal.countryCode} / ${config.tidal.locale}`);
  console.log(`  beatport        : ${config.beatport ? 'configured' : 'not configured'}`);
};

try {
  main();
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
