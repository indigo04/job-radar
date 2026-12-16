import { describe, expect, it } from 'vitest';

import { ingestionJobSchema } from './ingestion-job.schema.js';

import { sourceExecutionSchema } from './source-execution.schema.js';

import {
  acquireScrapeRunSchema,
  heartbeatScrapeRunSchema,
  completeScrapeRunSchema,
} from './scrape-run.schema.js';

const job = ingestionJobSchema.parse({
  source: 'DJINNI',
  externalId: '123',

  title: 'Junior Fullstack Developer',
  company: 'Example Company',
  description: 'React and Node.js development',

  url: 'https://djinni.co/jobs/123/',

  category: 'FULLSTACK',
  seniority: 'JUNIOR',
  workFormat: 'REMOTE',
  employmentType: 'FULL_TIME',
  englishLevel: 'B1',

  salaryMin: 500,
  salaryMax: 1000,
  currency: 'USD',

  skills: ['React', 'Node.js'],
});

const success = {
  source: 'DJINNI',
  status: 'SUCCESS',

  startedAt: '2026-12-08T10:00:00.000Z',
  finishedAt: '2026-12-08T10:00:01.000Z',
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

const normalizationIssue = {
  stage: 'NORMALIZE',
  code: 'NORMALIZATION_FAILED',
  message: 'Invalid raw vacancy',
  rawIndex: 1,
};

const partial = {
  ...success,

  status: 'PARTIAL',

  counts: {
    fetched: 2,
    normalized: 1,
    rejected: 1,
    duplicates: 0,
  },

  issues: [normalizationIssue],
};

const failed = {
  ...success,

  status: 'FAILED',

  counts: {
    fetched: null,
    normalized: 0,
    rejected: 0,
    duplicates: 0,
  },

  jobs: [],

  issues: [
    {
      stage: 'FETCH',
      code: 'HTTP_RATE_LIMITED',
      httpStatus: 429,
      message: 'HTTP rate limit exceeded',
    },
  ],
};

describe('Ingestion job schema', () => {
  it('preserves valid normalized data', () => {
    expect(ingestionJobSchema.parse(job)).toEqual(job);
  });

  const invalidJobs: [string, unknown][] = [
    [
      'unknown field',
      {
        ...job,
        matchScore: 100,
      },
    ],
    [
      'missing category',
      {
        ...job,
        category: undefined,
      },
    ],
    [
      'unsafe URL protocol',
      {
        ...job,
        url: 'javascript:alert(1)',
      },
    ],
    [
      'URL containing credentials',
      {
        ...job,
        url: 'https://user:password@example.com/',
      },
    ],
    [
      'invalid salary precision',
      {
        ...job,
        salaryMin: 500.123,
      },
    ],
    [
      'salary exceeding database precision',
      {
        ...job,
        salaryMin: 10_000_000_000,
        salaryMax: 10_000_000_000,
      },
    ],
    [
      'reversed salary range',
      {
        ...job,
        salaryMin: 1500,
      },
    ],
    [
      'duplicate skills',
      {
        ...job,
        skills: ['React', 'React'],
      },
    ],
    [
      'oversized description',
      {
        ...job,
        description: 'a'.repeat(100_001),
      },
    ],
    [
      'invalid database text',
      {
        ...job,
        title: 'Developer\u0000',
      },
    ],
    [
      'unpaired Unicode surrogate',
      {
        ...job,
        description: '\uD800',
      },
    ],
    [
      'untrimmed external ID',
      {
        ...job,
        externalId: ' 123 ',
      },
    ],
  ];

  it.each(invalidJobs)('rejects %s', (_name, value) => {
    expect(ingestionJobSchema.safeParse(value).success).toBe(false);
  });
});

describe('Source execution schema', () => {
  const validCases: [string, unknown][] = [
    ['successful execution', success],
    [
      'empty successful execution',
      {
        ...success,
        jobs: [],

        counts: {
          fetched: 0,
          normalized: 0,
          rejected: 0,
          duplicates: 0,
        },
      },
    ],
    ['partial execution', partial],
    ['fetch failure', failed],
    [
      'all vacancies rejected',
      {
        ...failed,

        counts: {
          fetched: 1,
          normalized: 0,
          rejected: 1,
          duplicates: 0,
        },

        issues: [
          {
            ...normalizationIssue,
            rawIndex: 0,
          },
        ],
      },
    ],
    [
      'successful execution with duplicates',
      {
        ...success,

        counts: {
          fetched: 2,
          normalized: 1,
          rejected: 0,
          duplicates: 1,
        },
      },
    ],
  ];

  it.each(validCases)('accepts %s', (_name, value) => {
    expect(sourceExecutionSchema.parse(value)).toEqual(value);
  });

  const invalidCases: [string, unknown][] = [
    [
      'source mismatch',
      {
        ...success,
        jobs: [
          {
            ...job,
            source: 'DOU',
          },
        ],
      },
    ],
    [
      'duplicate external IDs',
      {
        ...success,

        jobs: [job, job],

        counts: {
          fetched: 2,
          normalized: 2,
          rejected: 0,
          duplicates: 0,
        },
      },
    ],
    [
      'unbalanced counters',
      {
        ...success,

        counts: {
          ...success.counts,
          fetched: 10,
        },
      },
    ],
    [
      'partial without rejected vacancies',
      {
        ...success,
        status: 'PARTIAL',
      },
    ],
    [
      'invalid rejected job index',
      {
        ...partial,
        issues: [
          {
            ...normalizationIssue,
            rawIndex: 2,
          },
        ],
      },
    ],
    [
      'failed execution containing valid jobs',
      {
        ...success,
        status: 'FAILED',
      },
    ],
    [
      'skipped completion',
      {
        ...success,
        status: 'SKIPPED',
      },
    ],
    [
      'HTTP status mismatch',
      {
        ...failed,

        issues: [
          {
            stage: 'FETCH',
            code: 'HTTP_RATE_LIMITED',
            httpStatus: 403,
            message: 'HTTP error',
          },
        ],
      },
    ],
    [
      'invalid timestamp order',
      {
        ...success,
        finishedAt: '2026-12-08T09:00:00.000Z',
      },
    ],
    [
      'duplicates without valid vacancies',
      {
        ...success,
        jobs: [],

        counts: {
          fetched: 1,
          normalized: 0,
          rejected: 0,
          duplicates: 1,
        },
      },
    ],
    [
      'duplicate rejected indexes',
      {
        ...partial,

        counts: {
          fetched: 3,
          normalized: 1,
          rejected: 2,
          duplicates: 0,
        },

        issues: [normalizationIssue, normalizationIssue],
      },
    ],
    [
      'unexpected issue stage',
      {
        ...partial,

        issues: [
          {
            ...normalizationIssue,
            stage: 'FETCH',
          },
        ],
      },
    ],
    [
      'negative execution duration',
      {
        ...success,
        durationMs: -1,
      },
    ],
    [
      'unknown fetch count for SUCCESS',
      {
        ...success,
        jobs: [],

        counts: {
          fetched: null,
          normalized: 0,
          rejected: 0,
          duplicates: 0,
        },
      },
    ],
  ];

  it.each(invalidCases)('rejects %s', (_name, value) => {
    expect(sourceExecutionSchema.safeParse(value).success).toBe(false);
  });
});

describe('Scrape run contracts', () => {
  const leaseToken = 'a'.repeat(64);

  const acquire = {
    requestId: '550e8400-e29b-41d4-a716-446655440000',
    source: 'DJINNI',
    trigger: 'LOCAL',
    leaseToken,
  };

  it('accepts a valid acquire request', () => {
    expect(acquireScrapeRunSchema.parse(acquire)).toEqual(acquire);
  });

  it('accepts a valid heartbeat request', () => {
    expect(
      heartbeatScrapeRunSchema.parse({
        leaseToken,
      }),
    ).toEqual({
      leaseToken,
    });
  });

  it('accepts a valid completion request', () => {
    const input = {
      leaseToken,
      result: success,
    };

    expect(completeScrapeRunSchema.parse(input)).toEqual(input);
  });

  it('rejects malformed lease tokens', () => {
    expect(
      acquireScrapeRunSchema.safeParse({
        ...acquire,
        leaseToken: 'secret',
      }).success,
    ).toBe(false);
  });

  it('rejects invalid request IDs', () => {
    expect(
      acquireScrapeRunSchema.safeParse({
        ...acquire,
        requestId: 'invalid',
      }).success,
    ).toBe(false);
  });

  it('rejects unexpected heartbeat properties', () => {
    expect(
      heartbeatScrapeRunSchema.safeParse({
        leaseToken,
        leaseExpiresAt: '2099-01-01T00:00:00Z',
      }).success,
    ).toBe(false);
  });
});

describe('Issue consistency at the ingestion boundary', () => {
  it.each([
    ['HTTP_FORBIDDEN', 403, true],
    ['HTTP_FORBIDDEN', 500, false],
    ['HTTP_ERROR', 500, true],
    ['HTTP_ERROR', undefined, false],
    ['HTTP_ERROR', 403, false],
    ['HTTP_ERROR', 429, false],
    ['FETCH_FAILED', 500, false],
  ] as const)('checks %s against HTTP %s', (code, httpStatus, valid) => {
    expect(
      sourceExecutionSchema.safeParse({
        ...failed,
        issues: [{ ...failed.issues[0], code, httpStatus }],
      }).success,
    ).toBe(valid);
  });
  it('rejects an index for a failed fetch and a fetch error for a rejected record', () => {
    for (const payload of [
      { ...failed, issues: [{ ...failed.issues[0], rawIndex: 0 }] },
      { ...failed, issues: [normalizationIssue] },
      { ...partial, issues: [failed.issues[0]] },
      { ...partial, issues: [{ ...normalizationIssue, rawIndex: undefined }] },
      { ...partial, issues: [] },
    ])
      expect(
        sourceExecutionSchema.safeParse(payload).error?.issues[0].path[0],
      ).toBe('issues');
  });
  it('rejects invalid and credential-bearing URLs', () => {
    for (const url of [
      '::',
      'https://:pwd@example.org',
      'https://user@example.org',
      'ftp://example.org',
    ])
      expect(ingestionJobSchema.safeParse({ ...job, url }).success).toBe(false);
  });
});

it('requires zero counters when fetch size is unknown', () => {
  const invalid = { ...failed, counts: { ...failed.counts, rejected: 1 } };
  expect(sourceExecutionSchema.safeParse(invalid).error?.issues).toContainEqual(
    expect.objectContaining({
      path: ['counts'],
      message: 'Unknown fetch count requires zero job counters',
    }),
  );
});

describe.each(['url', 'companyLogo'] as const)('Wire URL field %s', (field) => {
  it.each([
    'https://example.org/a\0b',
    'https://example.org/\ud800',
    ' https://example.org/job ',
    'https://example.org/j\nob',
  ])('rejects unsafe or silently rewritten input %#', (value) => {
    const result = ingestionJobSchema.safeParse({ ...job, [field]: value });
    expect(result.error?.issues[0].path).toEqual([field]);
  });

  it('preserves a valid Unicode path and encoded characters', () => {
    const value = 'https://example.org/вакансії/🚀?q=Type%20Script';
    expect(ingestionJobSchema.parse({ ...job, [field]: value })[field]).toBe(
      value,
    );
  });
});
