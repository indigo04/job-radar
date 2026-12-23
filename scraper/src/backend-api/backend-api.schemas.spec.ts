import { describe, expect, it } from 'vitest';

import {
  JobSource,
  JobCategory,
  Seniority,
  WorkFormat,
  EmploymentType,
  EnglishLevel,
} from '../common/enums/job.enums.js';

import { BACKEND_API_LIMITS as LIMITS } from './backend-api.limits.js';

import {
  acquireScrapeRunSchema,
  heartbeatScrapeRunSchema,
  completeScrapeRunSchema,
  apiJobSchema,
  apiExecutionIssueSchema,
  apiSourceExecutionSchema,
  sourcesResponseSchema,
  leaseAcquisitionResultSchema,
  leaseHeartbeatResultSchema,
  ingestionCompletionResultSchema,
} from './backend-api.schemas.js';

import type { CompleteScrapeRunInput } from '../types/backend-api.types.js';

const RUN_ID = '550e8400-e29b-41d4-a716-446655440000';

const REQUEST_ID = '550e8400-e29b-41d4-a716-446655440001';

const LEASE_TOKEN = 'a'.repeat(64);

const job = {
  source: JobSource.DJINNI,

  externalId: '123',

  title: 'Junior Developer',
  company: 'Example Company',
  description: 'React development',

  url: 'https://example.com/jobs/123/',

  category: JobCategory.FRONTEND,
  seniority: Seniority.JUNIOR,
  workFormat: WorkFormat.REMOTE,
  employmentType: EmploymentType.FULL_TIME,
  englishLevel: EnglishLevel.B1,

  skills: ['React', 'TypeScript'],
};

const completionInput = {
  leaseToken: LEASE_TOKEN,

  result: {
    source: JobSource.DJINNI,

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

    jobs: [job],
    issues: [],
  },
} satisfies CompleteScrapeRunInput;

const acquireInput = {
  requestId: REQUEST_ID,
  source: JobSource.DJINNI,
  trigger: 'MANUAL',
  leaseToken: LEASE_TOKEN,
};

const acquisitionResponse = {
  runId: RUN_ID,
  requestId: REQUEST_ID,
  source: JobSource.DJINNI,

  startedAt: '2026-12-08T12:00:00.000Z',

  leaseExpiresAt: '2026-12-08T12:05:00.000Z',

  heartbeatIntervalSeconds: 60,

  replayed: false,
};

const completionResponse = {
  runId: RUN_ID,
  requestId: REQUEST_ID,

  source: JobSource.DJINNI,
  status: 'SUCCESS',

  startedAt: '2026-12-08T12:00:00.000Z',
  finishedAt: '2026-12-08T12:00:02.000Z',

  durationMs: 1000,

  counts: completionInput.result.counts,

  persistence: {
    jobsFound: 1,
    jobsCreated: 1,
    jobsUpdated: 0,
    jobsSkipped: 0,
  },

  replayed: false,
};

const sourcesResponse = {
  sources: [
    {
      name: JobSource.DJINNI,

      baseUrl: 'https://djinni.co',

      isEnabled: true,

      lastAttemptAt: null,
      lastSuccessAt: null,
    },
  ],
};

describe('Backend API request schemas', () => {
  it('accepts acquire request without mutation', () => {
    expect(acquireScrapeRunSchema.parse(acquireInput)).toEqual(acquireInput);
  });

  it.each([
    { requestId: 'invalid' },
    { source: 'UNKNOWN' },
    { trigger: 'SCHEDULED' },
    { leaseToken: 'invalid' },
    { status: 'RUNNING' },
  ])('rejects invalid acquire input %#', (overrides) => {
    expect(
      acquireScrapeRunSchema.safeParse({
        ...acquireInput,
        ...overrides,
      }).success,
    ).toBe(false);
  });

  it('accepts heartbeat request', () => {
    const input = {
      leaseToken: LEASE_TOKEN,
    };

    expect(heartbeatScrapeRunSchema.parse(input)).toEqual(input);
  });

  it('rejects unexpected heartbeat fields', () => {
    expect(
      heartbeatScrapeRunSchema.safeParse({
        leaseToken: LEASE_TOKEN,
        runId: RUN_ID,
      }).success,
    ).toBe(false);
  });
});

describe('Backend API job schema', () => {
  it('preserves normalized job without transformations', () => {
    expect(apiJobSchema.parse(job)).toEqual(job);
  });

  it.each([
    { title: ' Junior Developer ' },
    { seniority: undefined },
    { skills: undefined },
    { skills: ['React', 'React'] },
    { salaryMin: 1000.123 },
    { salaryMin: 1500, salaryMax: 1000 },
    { url: 'ftp://example.com/job' },
    { externalId: 'x'.repeat(LIMITS.externalIdLength + 1) },
    { unexpectedField: true },
  ])('rejects invalid wire job %#', (overrides) => {
    expect(
      apiJobSchema.safeParse({
        ...job,
        ...overrides,
      }).success,
    ).toBe(false);
  });
});

describe('Backend API completion request', () => {
  it('accepts SUCCESS without modifying payload', () => {
    expect(completeScrapeRunSchema.parse(completionInput)).toEqual(
      completionInput,
    );
  });

  it('accepts PARTIAL execution', () => {
    const input = {
      ...completionInput,

      result: {
        ...completionInput.result,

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
      },
    };

    expect(completeScrapeRunSchema.parse(input)).toEqual(input);
  });

  it('accepts FAILED execution', () => {
    const input = {
      ...completionInput,

      result: {
        ...completionInput.result,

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
            message: 'HTTP rate limit exceeded',
            httpStatus: 429,
          },
        ],
      },
    };

    expect(completeScrapeRunSchema.parse(input)).toEqual(input);
  });

  it.each([
    {
      status: 'SKIPPED',
      skipReason: 'DISABLED',
    },
    {
      counts: {
        fetched: 2,
        normalized: 1,
        rejected: 0,
        duplicates: 0,
      },
    },
    {
      jobs: [
        {
          ...job,
          source: JobSource.DOU,
        },
      ],
    },
    {
      jobs: [job, job],

      counts: {
        fetched: 2,
        normalized: 2,
        rejected: 0,
        duplicates: 0,
      },
    },
    {
      finishedAt: '2026-12-07T12:00:00.000Z',
    },
    {
      durationMs: 0.5,
    },
  ])('rejects invalid execution result %#', (overrides) => {
    expect(
      completeScrapeRunSchema.safeParse({
        ...completionInput,

        result: {
          ...completionInput.result,
          ...overrides,
        },
      }).success,
    ).toBe(false);
  });
});

describe('Backend API response schemas', () => {
  it('accepts source list response', () => {
    expect(sourcesResponseSchema.parse(sourcesResponse)).toEqual(
      sourcesResponse,
    );
  });

  it('rejects duplicate sources', () => {
    expect(
      sourcesResponseSchema.safeParse({
        sources: [...sourcesResponse.sources, ...sourcesResponse.sources],
      }).success,
    ).toBe(false);
  });

  it('accepts lease acquisition response', () => {
    const incremental = {
      ...acquisitionResponse,
      source: 'ROBOTA_UA',
      recentExternalIds: ['42'],
    };
    expect(leaseAcquisitionResultSchema.parse(incremental)).toEqual(
      incremental,
    );
    expect(
      leaseAcquisitionResultSchema.safeParse({
        ...incremental,
        recentExternalIds: [42],
      }).success,
    ).toBe(false);
    expect(leaseAcquisitionResultSchema.parse(acquisitionResponse)).toEqual(
      acquisitionResponse,
    );
  });

  it('rejects lease expiration preceding start', () => {
    expect(
      leaseAcquisitionResultSchema.safeParse({
        ...acquisitionResponse,

        leaseExpiresAt: '2026-12-08T11:59:00.000Z',
      }).success,
    ).toBe(false);
  });

  it('accepts heartbeat response', () => {
    const response = {
      runId: RUN_ID,

      leaseExpiresAt: '2026-12-08T12:06:00.000Z',

      heartbeatIntervalSeconds: 60,
    };

    expect(leaseHeartbeatResultSchema.parse(response)).toEqual(response);
  });

  it('accepts completion response', () => {
    expect(ingestionCompletionResultSchema.parse(completionResponse)).toEqual(
      completionResponse,
    );
  });

  it('accepts replay with original persistence counters', () => {
    const response = {
      ...completionResponse,
      replayed: true,
    };

    expect(ingestionCompletionResultSchema.parse(response)).toEqual(response);
  });

  it('accepts committed FAILED execution', () => {
    const response = {
      ...completionResponse,

      status: 'FAILED',

      counts: {
        fetched: null,
        normalized: 0,
        rejected: 0,
        duplicates: 0,
      },

      persistence: {
        jobsFound: 0,
        jobsCreated: 0,
        jobsUpdated: 0,
        jobsSkipped: 0,
      },
    };

    expect(ingestionCompletionResultSchema.parse(response)).toEqual(response);
  });

  it('rejects inconsistent persistence counters', () => {
    expect(
      ingestionCompletionResultSchema.safeParse({
        ...completionResponse,

        persistence: {
          ...completionResponse.persistence,

          jobsUpdated: 1,
        },
      }).success,
    ).toBe(false);
  });

  it('rejects mismatch between normalized and persisted jobs', () => {
    expect(
      ingestionCompletionResultSchema.safeParse({
        ...completionResponse,

        persistence: {
          jobsFound: 0,
          jobsCreated: 0,
          jobsUpdated: 0,
          jobsSkipped: 0,
        },
      }).success,
    ).toBe(false);
  });
});

describe('Source execution boundary conditions', () => {
  const success = completionInput.result;
  const fetchIssue = {
    stage: 'FETCH',
    code: 'FETCH_FAILED',
    message: 'offline',
  };
  const invalidJob = {
    stage: 'VALIDATE',
    code: 'INVALID_NORMALIZED_JOB',
    message: 'missing title',
    rawIndex: 0,
  };
  const failed = {
    ...success,
    status: 'FAILED',
    counts: { fetched: null, normalized: 0, rejected: 0, duplicates: 0 },
    jobs: [],
    issues: [fetchIssue],
  };
  it.each([
    ['HTTP_FORBIDDEN', 403, true],
    ['HTTP_FORBIDDEN', 429, false],
    ['HTTP_ERROR', 502, true],
    ['HTTP_ERROR', undefined, false],
    ['HTTP_ERROR', 403, false],
    ['HTTP_ERROR', 429, false],
    ['FETCH_FAILED', 500, false],
  ] as const)('validates %s with status %s', (code, httpStatus, expected) => {
    expect(
      apiExecutionIssueSchema.safeParse({ ...fetchIssue, code, httpStatus })
        .success,
    ).toBe(expected);
  });
  it.each([
    [{ ...failed, issues: [] }, 'Expected one execution issue'],
    [{ ...failed, issues: [] }, 'FAILED requires execution issues'],
    [{ ...failed, issues: [invalidJob] }, 'Invalid issue for failed execution'],
    [
      { ...failed, issues: [{ ...fetchIssue, rawIndex: 0 }] },
      'Invalid issue for failed execution',
    ],
    [
      { ...failed, counts: { ...failed.counts, duplicates: 1 } },
      'Invalid execution counters',
    ],
    [{ ...success, issues: [invalidJob] }, 'SUCCESS cannot contain issues'],
    [
      { ...success, issues: [invalidJob] },
      'Rejected count does not match issues length',
    ],
    [{ ...success, issues: [fetchIssue] }, 'Invalid issue stage'],
    [{ ...success, issues: [fetchIssue] }, 'Invalid rejected job index'],
    [
      { ...success, issues: [{ ...invalidJob, rawIndex: 1 }] },
      'Invalid rejected job index',
    ],
    [
      { ...success, issues: [invalidJob, invalidJob] },
      'Duplicate rejected job index',
    ],
    [{ ...success, status: 'PARTIAL' }, 'Invalid execution status counters'],
    [{ ...success, jobs: [] }, 'Normalized count does not match jobs length'],
  ] as const)('rejects %s with %s', (value, message) => {
    expect(
      apiSourceExecutionSchema
        .safeParse(value)
        .error?.issues.map((x) => x.message),
    ).toContain(message);
  });
  it('accepts complete rejection of a known-size collection', () => {
    const value = {
      ...failed,
      counts: { ...failed.counts, fetched: 1, rejected: 1 },
      issues: [invalidJob],
    };
    expect(apiSourceExecutionSchema.parse(value)).toEqual(value);
  });
  it('rejects invalid URLs, inverted times and contradictory response counters', () => {
    expect(apiJobSchema.safeParse({ ...job, url: '::' }).success).toBe(false);
    for (const [change, path] of [
      [{ finishedAt: '2000-01-01T00:00:00Z' }, 'finishedAt'],
      [{ status: 'FAILED' }, 'counts'],
      [{ counts: { ...success.counts, fetched: 3 } }, 'counts'],
    ] as const) {
      expect(
        ingestionCompletionResultSchema.safeParse({
          ...completionResponse,
          ...change,
        }).error?.issues[0].path,
      ).toEqual([path]);
    }
  });
});

describe.each(['url', 'companyLogo'] as const)('Wire URL field %s', (field) => {
  it.each([
    'https://example.org/a\0b',
    'https://example.org/\ud800',
    ' https://example.org/job ',
    'https://example.org/j\nob',
  ])('rejects unsafe or silently rewritten input %#', (value) => {
    const result = apiJobSchema.safeParse({ ...job, [field]: value });
    expect(result.error?.issues[0].path).toEqual([field]);
  });

  it('preserves a valid Unicode path and encoded characters', () => {
    const value = 'https://example.org/вакансії/🚀?q=Type%20Script';
    expect(apiJobSchema.parse({ ...job, [field]: value })[field]).toBe(value);
  });
});
