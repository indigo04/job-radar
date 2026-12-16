import { describe, expect, it } from 'vitest';

import { JobSource } from '../common/enums/job.enums.js';

import { normalizedJobSchema } from '../common/schemas/normalized-job.schema.js';

import {
  assertSourceExecutionResult,
  ExecutionInvariantError,
} from './scrape-execution-invariants.js';

import type { SourceExecutionResult } from '../types/source-execution-result.js';

const source = JobSource.DJINNI;

const job = normalizedJobSchema.parse({
  source,

  externalId: '1',

  title: 'Junior Developer',
  company: 'Example Company',

  description: 'React development',

  url: 'https://example.com/jobs/1/',
});

const valid: SourceExecutionResult = {
  source,
  status: 'SUCCESS',

  startedAt: '2026-12-07T12:00:00.000Z',
  finishedAt: '2026-12-07T12:00:01.000Z',
  durationMs: 1000,

  counts: {
    fetched: 1,
    normalized: 1,
    rejected: 0,
    duplicates: 0,
  },

  jobs: [job],
  issues: [],
};

describe('Source execution invariants', () => {
  it('accepts a valid execution result', () => {
    expect(() => assertSourceExecutionResult(valid, source)).not.toThrow();
  });

  it('distinguishes a skipped lease from an empty fetch or a failed attempt', () => {
    const skipped: SourceExecutionResult = {
      ...valid,
      status: 'SKIPPED',
      skipReason: 'OVERLAPPING_RUN',
      counts: { ...valid.counts, fetched: null, normalized: 0 },
      jobs: [],
    };
    expect(() => assertSourceExecutionResult(skipped, source)).not.toThrow();
    expect(() =>
      assertSourceExecutionResult(
        { ...skipped, counts: { ...skipped.counts, fetched: 0 } },
        source,
      ),
    ).toThrow('Invalid SKIPPED result');
    expect(() =>
      assertSourceExecutionResult(
        {
          ...skipped,
          issues: [
            { stage: 'FETCH', code: 'FETCH_FAILED', message: 'Offline' },
          ],
        },
        source,
      ),
    ).toThrow('Invalid SKIPPED result');
  });

  const invalidCases: [string, SourceExecutionResult][] = [
    [
      'negative counters',
      {
        ...valid,

        counts: {
          ...valid.counts,
          duplicates: -1,
        },
      },
    ],

    [
      'unbalanced fetched count',
      {
        ...valid,

        counts: {
          ...valid.counts,
          fetched: 10,
        },
      },
    ],

    [
      'incorrect normalized count',
      {
        ...valid,

        counts: {
          ...valid.counts,
          normalized: 0,
        },
      },
    ],

    [
      'duplicate external IDs',
      {
        ...valid,

        counts: {
          fetched: 2,
          normalized: 2,
          rejected: 0,
          duplicates: 0,
        },

        jobs: [job, job],
      },
    ],

    [
      'partial status without rejected jobs',
      {
        ...valid,
        status: 'PARTIAL',
      },
    ],

    [
      'invalid rejected job index',
      {
        ...valid,
        status: 'PARTIAL',

        counts: {
          fetched: 2,
          normalized: 1,
          rejected: 1,
          duplicates: 0,
        },

        issues: [
          {
            stage: 'NORMALIZE',
            code: 'NORMALIZATION_FAILED',
            message: 'Invalid job',
            rawIndex: 2,
          },
        ],
      },
    ],
  ];

  it.each(invalidCases)('rejects %s', (_name, result) => {
    expect(() => assertSourceExecutionResult(result, source)).toThrow(
      ExecutionInvariantError,
    );
  });

  it('rejects an unexpected execution source', () => {
    expect(() => assertSourceExecutionResult(valid, JobSource.DOU)).toThrow(
      'Execution result source mismatch',
    );
  });
});

it('validates all-rejected batches and rejects unknown execution states', () => {
  const failed = {
    ...valid,
    status: 'FAILED',
    jobs: [],
    counts: { ...valid.counts, normalized: 0, rejected: 1 },
    issues: [
      {
        stage: 'VALIDATE',
        code: 'INVALID_NORMALIZED_JOB',
        message: 'invalid',
        rawIndex: 0,
      },
    ],
  } as SourceExecutionResult;
  expect(() => assertSourceExecutionResult(failed, source)).not.toThrow();
  expect(() =>
    assertSourceExecutionResult(
      { ...valid, status: 'INVALID' } as unknown as SourceExecutionResult,
      source,
    ),
  ).toThrow('Unknown execution status');
});
