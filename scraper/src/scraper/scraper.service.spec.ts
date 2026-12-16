import { describe, expect, it, vi } from 'vitest';

import { JobSource } from '../common/enums/job.enums.js';

import {
  normalizedJobSchema,
  type NormalizedJob,
} from '../common/schemas/normalized-job.schema.js';

import { executeSourceAdapter } from './scraper.service.js';

function createJob(externalId: string): NormalizedJob {
  return normalizedJobSchema.parse({
    source: JobSource.DJINNI,
    externalId,

    title: 'Junior Fullstack Developer',
    company: 'Example Company',

    description: 'React and Node.js development',

    url: `https://djinni.co/jobs/${externalId}/`,
  });
}

function createAdapter(
  jobs: NormalizedJob[],

  normalizeJob: (job: NormalizedJob) => NormalizedJob = (job) => job,
) {
  return {
    source: JobSource.DJINNI,

    fetchJobs: vi.fn(async () => jobs),

    normalizeJob: vi.fn(normalizeJob),
  };
}

describe('executeSourceAdapter', () => {
  it('rejects an oversized field before reserving the external ID', async () => {
    const job = createJob('1');
    const result = await executeSourceAdapter(
      createAdapter([{ ...job, title: 'x'.repeat(501) }, job]),
    );
    expect(result.status).toBe('PARTIAL');
    expect(result.jobs).toEqual([job]);
    expect(result.counts).toEqual({
      fetched: 2,
      normalized: 1,
      rejected: 1,
      duplicates: 0,
    });
    expect(result.issues).toMatchObject([
      { stage: 'VALIDATE', code: 'INVALID_NORMALIZED_JOB', rawIndex: 0 },
    ]);
  });

  it('returns successful execution', async () => {
    const jobs = [createJob('1'), createJob('2')];

    const adapter = createAdapter(jobs);

    const result = await executeSourceAdapter(adapter);

    expect(result.status).toBe('SUCCESS');

    expect(result.source).toBe(JobSource.DJINNI);

    expect(result.jobs).toEqual(jobs);

    expect(result.counts).toEqual({
      fetched: 2,
      normalized: 2,
      rejected: 0,
      duplicates: 0,
    });

    expect(result.issues).toEqual([]);

    expect(result.durationMs).toBeGreaterThanOrEqual(0);

    expect(Date.parse(result.startedAt)).not.toBeNaN();

    expect(Date.parse(result.finishedAt)).not.toBeNaN();

    expect(adapter.fetchJobs).toHaveBeenCalledTimes(1);

    expect(adapter.normalizeJob).toHaveBeenCalledTimes(2);
  });

  it('handles empty results without errors', async () => {
    const adapter = createAdapter([]);

    const result = await executeSourceAdapter(adapter);

    expect(result.status).toBe('SUCCESS');

    expect(result.counts).toEqual({
      fetched: 0,
      normalized: 0,
      rejected: 0,
      duplicates: 0,
    });

    expect(result.jobs).toEqual([]);
    expect(result.issues).toEqual([]);

    expect(adapter.normalizeJob).not.toHaveBeenCalled();
  });

  it('deduplicates normalized external IDs', async () => {
    const first = createJob('1');

    const duplicate = {
      ...first,
      title: 'Another title',
    };

    const adapter = createAdapter([first, duplicate, createJob('2')]);

    const result = await executeSourceAdapter(adapter);

    expect(result.status).toBe('SUCCESS');

    expect(result.jobs).toEqual([first, createJob('2')]);

    expect(result.counts).toEqual({
      fetched: 3,
      normalized: 2,
      rejected: 0,
      duplicates: 1,
    });
  });

  it('isolates normalization and validation errors', async () => {
    const adapter = createAdapter(
      [createJob('1'), createJob('2'), createJob('3'), createJob('4')],

      (job) => {
        switch (job.externalId) {
          case '2':
            throw new Error('Normalization failed');

          case '3':
            return {
              ...job,
              url: 'invalid-url',
            };

          case '4':
            return {
              ...job,
              source: JobSource.DOU,
            };

          default:
            return job;
        }
      },
    );

    const result = await executeSourceAdapter(adapter);

    expect(result.status).toBe('PARTIAL');

    expect(result.counts).toEqual({
      fetched: 4,
      normalized: 1,
      rejected: 3,
      duplicates: 0,
    });

    expect(result.jobs).toEqual([createJob('1')]);

    expect(result.issues).toHaveLength(3);

    expect(
      result.issues.map((issue) => ({
        stage: issue.stage,
        rawIndex: issue.rawIndex,
      })),
    ).toEqual([
      {
        stage: 'NORMALIZE',
        rawIndex: 1,
      },
      {
        stage: 'VALIDATE',
        rawIndex: 2,
      },
      {
        stage: 'VALIDATE',
        rawIndex: 3,
      },
    ]);

    expect(result.issues[2].message).toContain('Source mismatch');
  });

  it('returns FAILED when all jobs are rejected', async () => {
    const adapter = createAdapter(
      [createJob('1'), createJob('2')],

      () => {
        throw new Error('Invalid raw job');
      },
    );

    const result = await executeSourceAdapter(adapter);

    expect(result.status).toBe('FAILED');

    expect(result.counts).toEqual({
      fetched: 2,
      normalized: 0,
      rejected: 2,
      duplicates: 0,
    });

    expect(result.jobs).toEqual([]);
    expect(result.issues).toHaveLength(2);
  });

  it('handles fetch failures', async () => {
    const adapter = {
      source: JobSource.DJINNI,

      fetchJobs: vi.fn(async () => {
        throw new Error('HTTP request failed');
      }),

      normalizeJob: vi.fn((job: NormalizedJob) => job),
    };

    const result = await executeSourceAdapter(adapter);

    expect(result.status).toBe('FAILED');

    expect(result.counts).toEqual({
      fetched: null,
      normalized: 0,
      rejected: 0,
      duplicates: 0,
    });

    expect(result.jobs).toEqual([]);

    expect(result.issues).toEqual([
      {
        stage: 'FETCH',
        code: 'FETCH_FAILED',
        message: 'HTTP request failed',
      },
    ]);

    expect(adapter.normalizeJob).not.toHaveBeenCalled();
  });

  it('accepts valid jobs after invalid duplicates', async () => {
    const validJob = createJob('1');

    const adapter = createAdapter([
      {
        ...validJob,
        url: 'invalid-url',
      },
      validJob,
      validJob,
    ]);

    const result = await executeSourceAdapter(adapter);

    expect(result.status).toBe('PARTIAL');

    expect(result.jobs).toEqual([validJob]);

    expect(result.counts).toEqual({
      fetched: 3,
      normalized: 1,
      rejected: 1,
      duplicates: 1,
    });

    const { fetched, normalized, rejected, duplicates } = result.counts;

    expect(fetched).toBe(normalized + rejected + duplicates);
  });
});

it('rejects a malformed collection before normalization', async () => {
  const adapter = createAdapter([]);
  adapter.fetchJobs.mockResolvedValueOnce(null as unknown as NormalizedJob[]);
  const result = await executeSourceAdapter(adapter);
  expect(result).toMatchObject({
    status: 'FAILED',
    issues: [{ code: 'INVALID_RAW_COLLECTION' }],
  });
  expect(adapter.normalizeJob).not.toHaveBeenCalled();
});
