import { describe, expect, it } from 'vitest';
import { jobPercent } from '../src/lib/job-progress';
import type { JobView } from '../src/lib/job-types';

const job = (overrides: Partial<JobView> = {}): JobView => ({
  id: 'j1',
  kind: 'cleanup',
  status: 'running',
  phase: 'removing',
  done: 0,
  total: null,
  message: '',
  error: null,
  result: null,
  ...overrides,
});

describe('jobPercent', () => {
  it('returns null without a job', () => {
    expect(jobPercent(null)).toBeNull();
  });

  it('is indeterminate while running without a total', () => {
    expect(jobPercent(job({ total: null }))).toBeNull();
  });

  it('computes the running percentage', () => {
    expect(jobPercent(job({ done: 45, total: 90 }))).toBe(50);
    expect(jobPercent(job({ done: 1, total: 3 }))).toBe(33);
  });

  it('is full while running when there is nothing to do', () => {
    expect(jobPercent(job({ done: 0, total: 0 }))).toBe(100);
  });

  it('is full when the job is done, even with total 0', () => {
    expect(jobPercent(job({ status: 'done', done: 0, total: 0 }))).toBe(100);
  });

  it('is full when the job failed', () => {
    expect(jobPercent(job({ status: 'error', error: 'boom' }))).toBe(100);
  });

  it('never exceeds 100', () => {
    expect(jobPercent(job({ done: 120, total: 90 }))).toBe(100);
  });
});
