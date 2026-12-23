import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

const escapeValue = (value: string): string =>
  String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'");

/**
 * Update a `KEY='value'` entry in `.env`, appending it when missing.
 *
 * The original CLI only rewrote existing keys; appending makes the OAuth
 * command work on a fresh file.
 */
export const updateEnvVariable = (key: string, value: string, filePath = '.env'): void => {
  const content = existsSync(filePath) ? readFileSync(filePath, 'utf8') : '';
  const line = `${key}='${escapeValue(value)}'`;
  const pattern = new RegExp(`^${key}=.*`, 'm');

  const next = pattern.test(content)
    ? content.replace(pattern, line)
    : `${content}${content && !content.endsWith('\n') ? '\n' : ''}${line}\n`;

  writeFileSync(filePath, next, { mode: 0o600 });
  // `mode` only applies on creation; keep existing files private too (the
  // file can hold Tidal/Beatport tokens and API keys).
  chmodSync(filePath, 0o600);
};
