import { chmodSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { updateEnvVariable } from '../src/env-file';

const tempFile = (name = '.env') => {
  const dir = mkdtempSync(join(tmpdir(), 'tidal-env-'));
  return join(dir, name);
};

describe('updateEnvVariable', () => {
  it('creates the file with mode 600 and writes quoted values', () => {
    const file = tempFile();
    updateEnvVariable('TIDAL_ACCESS_TOKEN', 'abc123', file);

    expect(readFileSync(file, 'utf8')).toBe("TIDAL_ACCESS_TOKEN='abc123'\n");
    expect(statSync(file).mode & 0o777).toBe(0o600);
  });

  it('replaces an existing entry and tightens a permissive file', () => {
    const file = tempFile();
    updateEnvVariable('TIDAL_REFRESH_TOKEN', 'old', file);
    chmodSync(file, 0o644);
    updateEnvVariable('TIDAL_REFRESH_TOKEN', "new'value\\x", file);

    expect(readFileSync(file, 'utf8')).toBe("TIDAL_REFRESH_TOKEN='new\\'value\\\\x'\n");
    expect(statSync(file).mode & 0o777).toBe(0o600);
  });

  it('appends without touching other keys', () => {
    const file = tempFile();
    updateEnvVariable('A', '1', file);
    updateEnvVariable('B', '2', file);
    expect(readFileSync(file, 'utf8')).toBe("A='1'\nB='2'\n");
  });
});
