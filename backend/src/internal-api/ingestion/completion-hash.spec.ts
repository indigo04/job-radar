import {
  describe,
  expect,
  it,
} from 'vitest';

import {
  sourceExecutionSchema,
  type SourceExecution,
} from '../schemas/source-execution.schema.js';

import {
  hashCompletionResult,
  serializeCompletionResult,
} from './completion-hash.js';

const result = sourceExecutionSchema.parse({
  source: 'DJINNI',
  status: 'SUCCESS',

  startedAt: '2026-12-08T12:00:00.000Z',
  finishedAt: '2026-12-08T12:00:01.000Z',

  durationMs: 1000,

  counts: {
    fetched: 1,
    normalized: 1,
    rejected: 0,
    duplicates: 0,
  },

  jobs: [
    {
      source: 'DJINNI',

      externalId: '123',

      title: 'Junior Developer',
      company: 'Example Company',

      description: 'React development',

      url: 'https://example.com/jobs/123/',

      category: 'FRONTEND',
      seniority: 'JUNIOR',
      workFormat: 'REMOTE',
      employmentType: 'FULL_TIME',
      englishLevel: 'B1',

      skills: [
        'React',
        'TypeScript',
      ],
    },
  ],

  issues: [],
});

function reverseObjectKeys(
  value: unknown,
): unknown {
  if (Array.isArray(value)) {
    return value.map(reverseObjectKeys);
  }

  if (
    value !== null &&
    typeof value === 'object'
  ) {
    return Object.fromEntries(
      Object.entries(value)
        .reverse()
        .map(([key, item]) => [
          key,
          reverseObjectKeys(item),
        ]),
    );
  }

  return value;
}

describe('Completion hashing', () => {
  it('returns a lowercase SHA-256 hexadecimal hash', () => {
    expect(
      hashCompletionResult(result),
    ).toMatch(/^[a-f0-9]{64}$/u);
  });

  it('produces deterministic hashes', () => {
    expect(
      hashCompletionResult(result),
    ).toBe(
      hashCompletionResult(
        structuredClone(result),
      ),
    );
  });

  it('ignores object property order recursively', () => {
    const reordered =
      reverseObjectKeys(result) as SourceExecution;

    expect(
      JSON.stringify(reordered),
    ).not.toBe(
      JSON.stringify(result),
    );

    expect(
      hashCompletionResult(reordered),
    ).toBe(
      hashCompletionResult(result),
    );
  });

  it('ignores undefined optional properties', () => {
    const withUndefined = {
      ...result,

      jobs: result.jobs.map(job => ({
        ...job,

        location: undefined,
        salaryMin: undefined,
        publishedAt: undefined,
      })),
    };

    expect(
      hashCompletionResult(withUndefined),
    ).toBe(
      hashCompletionResult(result),
    );
  });

  it('preserves the complete JSON payload', () => {
    const serialized =
      serializeCompletionResult(result);

    expect(
      JSON.parse(serialized),
    ).toEqual(
      JSON.parse(JSON.stringify(result)),
    );
  });

  it('does not mutate the execution result', () => {
    const before = structuredClone(result);

    hashCompletionResult(result);

    expect(result).toEqual(before);
  });

  it('detects changed job content', () => {
    const changed = {
      ...result,

      jobs: result.jobs.map(job => ({
        ...job,

        title: 'Middle Developer',
      })),
    };

    expect(
      hashCompletionResult(changed),
    ).not.toBe(
      hashCompletionResult(result),
    );
  });

  it('detects changed skills', () => {
    const changed = {
      ...result,

      jobs: result.jobs.map(job => ({
        ...job,

        skills: [
          ...job.skills,
          'Next.js',
        ],
      })),
    };

    expect(
      hashCompletionResult(changed),
    ).not.toBe(
      hashCompletionResult(result),
    );
  });

  it('treats array order as significant', () => {
    const reordered = {
      ...result,

      jobs: result.jobs.map(job => ({
        ...job,

        skills: [...job.skills].reverse(),
      })),
    };

    expect(
      hashCompletionResult(reordered),
    ).not.toBe(
      hashCompletionResult(result),
    );
  });

  it('detects changed execution counters', () => {
    const changed = sourceExecutionSchema.parse({
      ...result,

      counts: {
        ...result.counts,

        fetched: 2,
        duplicates: 1,
      },
    });

    expect(
      hashCompletionResult(changed),
    ).not.toBe(
      hashCompletionResult(result),
    );
  });

  it('detects changed execution duration', () => {
    const changed = {
      ...result,

      durationMs: 999,
    };

    expect(
      hashCompletionResult(changed),
    ).not.toBe(
      hashCompletionResult(result),
    );
  });

  it('detects changed execution issues', () => {
    const partial = sourceExecutionSchema.parse({
      ...result,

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
          message: 'Invalid vacancy',
          rawIndex: 1,
        },
      ],
    });

    const changed = {
      ...partial,

      issues: partial.issues.map(issue => ({
        ...issue,

        message: 'Another normalization error',
      })),
    };

    expect(
      hashCompletionResult(changed),
    ).not.toBe(
      hashCompletionResult(partial),
    );
  });
});