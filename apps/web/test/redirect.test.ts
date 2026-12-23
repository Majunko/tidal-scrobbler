import { describe, expect, it } from 'vitest';
import { safeNextPath } from '../src/lib/server/redirect';

describe('safeNextPath', () => {
  it('keeps relative paths including queries', () => {
    expect(safeNextPath('/')).toBe('/');
    expect(safeNextPath('/history?sort=date')).toBe('/history?sort=date');
    expect(safeNextPath('/settings#password')).toBe('/settings#password');
  });

  it('rejects absolute and protocol-relative URLs', () => {
    expect(safeNextPath('https://evil.example/')).toBe('/');
    expect(safeNextPath('//evil.example/')).toBe('/');
    expect(safeNextPath('http://evil.example')).toBe('/');
  });

  it('rejects backslash and control-character bypasses', () => {
    expect(safeNextPath('/\\evil.example')).toBe('/');
    expect(safeNextPath('/\tevil')).toBe('/');
    expect(safeNextPath('/\r\nSet-Cookie: x=1')).toBe('/');
  });

  it('falls back to root for empty or invalid values', () => {
    expect(safeNextPath(null)).toBe('/');
    expect(safeNextPath('')).toBe('/');
    expect(safeNextPath('relative')).toBe('/');
  });
});
