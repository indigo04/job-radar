import { z } from 'zod';

import {
  JobSource,
  JobCategory,
  Seniority,
  WorkFormat,
  EmploymentType,
  EnglishLevel,
  Currency,
} from '../common/enums/job.enums.js';

import { BACKEND_API_LIMITS as LIMITS } from './backend-api.limits.js';

import type {
  SourceExecutionCounts,
  SourceExecutionErrorCode,
  SourceExecutionStage,
} from '../types/source-execution-result.js';

import type { ScrapeTrigger } from '../types/scrape-options.js';

// ================================================
// Common schemas.
// ================================================

/** Require a UUID for the run identifier in internal routes. */
export const scrapeRunIdSchema = z.uuid();

/** Validate the lowercase hexadecimal secret presented by a lease owner. */
export const leaseTokenSchema = z.string().regex(/^[a-f0-9]{64}$/u);

const timestampSchema = z.iso.datetime({
  offset: true,
});

const sourceSchema = z.enum(JobSource);

const scrapeTriggerSchema = z.enum([
  'LOCAL',
  'GITHUB_ACTIONS',
  'MANUAL',
] satisfies ScrapeTrigger[]);

const completionStatusSchema = z.enum(['SUCCESS', 'PARTIAL', 'FAILED']);

const durationSchema = z.number().int().nonnegative().max(LIMITS.maxDurationMs);

/** Restrict an execution counter to an inclusive nonnegative integer range. */
function countSchema(max: number) {
  return z.number().int().nonnegative().max(max);
}

/** Reject NUL and unpaired UTF-16 surrogate code points. */
function isSafeText(value: string): boolean {
  return !value.includes('\0') && !/\p{Surrogate}/u.test(value);
}

/** Require nonempty, already trimmed text that fits the storage limit. */
function requiredText(max: number) {
  return z
    .string()
    .min(1)
    .max(max)
    .refine(isSafeText)
    .refine((value) => value.trim() === value);
}

// Reject URL rewrites before Zod trims or strips line breaks and tabs.
const httpUrlSchema = z
  .string()
  .max(LIMITS.urlLength)
  .refine(isSafeText)
  .refine((value) => value === value.trim() && !/[\t\r\n]/u.test(value))
  .pipe(z.url())
  .refine((value) => {
    try {
      const url = new URL(value);

      return (
        ['http:', 'https:'].includes(url.protocol) &&
        !url.username &&
        !url.password
      );
    } catch {
      return false;
    }
  });

const salarySchema = z
  .number()
  .nonnegative()
  .max(LIMITS.maxSalary)
  .refine((value) => /^\d+(?:\.\d{1,2})?$/u.test(String(value)));

// ================================================
// Normalized job wire contract.
// ================================================

/** Check a normalized vacancy against the backend wire format before transmission. */
export const apiJobSchema = z
  .strictObject({
    source: sourceSchema,

    externalId: requiredText(LIMITS.externalIdLength),

    title: requiredText(LIMITS.titleLength),

    company: requiredText(LIMITS.companyLength),

    companyLogo: httpUrlSchema.optional(),

    description: requiredText(LIMITS.descriptionLength),

    url: httpUrlSchema,

    category: z.enum(JobCategory),
    seniority: z.enum(Seniority),
    workFormat: z.enum(WorkFormat),
    employmentType: z.enum(EmploymentType),
    englishLevel: z.enum(EnglishLevel),

    location: z
      .string()
      .max(LIMITS.locationLength)
      .refine(isSafeText)
      .optional(),

    experienceYears: z.number().nonnegative().optional(),

    salaryMin: salarySchema.optional(),
    salaryMax: salarySchema.optional(),

    currency: z.enum(Currency).optional(),

    skills: z
      .array(requiredText(LIMITS.skillLength))
      .max(LIMITS.maxSkills)
      .refine(
        (skills) => new Set(skills).size === skills.length,
        'Duplicate skills',
      ),

    publishedAt: timestampSchema.optional(),
  })
  .refine(
    (job) =>
      job.salaryMin === undefined ||
      job.salaryMax === undefined ||
      job.salaryMin <= job.salaryMax,
    {
      path: ['salaryMin'],
      message: 'salaryMin must not exceed salaryMax',
    },
  );

// ================================================
// Source execution issue contract.
// ================================================

const issueStageSchema = z.enum([
  'FETCH',
  'NORMALIZE',
  'VALIDATE',
  'EXECUTE',
] satisfies SourceExecutionStage[]);

const issueCodeSchema = z.enum([
  'HTTP_FORBIDDEN',
  'HTTP_RATE_LIMITED',
  'HTTP_ERROR',
  'NETWORK_TIMEOUT',
  'NETWORK_ERROR',
  'FETCH_FAILED',
  'INVALID_RAW_COLLECTION',
  'NORMALIZATION_FAILED',
  'INVALID_NORMALIZED_JOB',
  'SOURCE_MISMATCH',
  'EXECUTION_FAILED',
  'RESULT_INVARIANT_VIOLATION',
] satisfies SourceExecutionErrorCode[]);

/** Validate issue details and their relationship to HTTP status codes. */
export const apiExecutionIssueSchema = z
  .strictObject({
    stage: issueStageSchema,
    code: issueCodeSchema,

    message: z.string().max(LIMITS.issueMessageLength).refine(isSafeText),

    rawIndex: countSchema(LIMITS.maxFetchedJobs - 1).optional(),

    httpStatus: z.number().int().min(100).max(599).optional(),
  })
  .superRefine((issue, ctx) => {
    const expectedStatus =
      issue.code === 'HTTP_FORBIDDEN'
        ? 403
        : issue.code === 'HTTP_RATE_LIMITED'
          ? 429
          : undefined;

    if (expectedStatus !== undefined && issue.httpStatus !== expectedStatus) {
      ctx.addIssue({
        code: 'custom',
        path: ['httpStatus'],
        message: 'HTTP status does not match issue code',
      });
    }

    if (
      issue.code === 'HTTP_ERROR' &&
      (issue.httpStatus === undefined ||
        issue.httpStatus === 403 ||
        issue.httpStatus === 429)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['httpStatus'],
        message: 'Invalid generic HTTP error status',
      });
    }

    if (
      !['HTTP_FORBIDDEN', 'HTTP_RATE_LIMITED', 'HTTP_ERROR'].includes(
        issue.code,
      ) &&
      issue.httpStatus !== undefined
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['httpStatus'],
        message: 'Unexpected HTTP status',
      });
    }
  });

// ================================================
// Execution counters.
// ================================================

/** Bound source counters and allow a null total for failed fetches. */
export const apiExecutionCountsSchema = z.strictObject({
  fetched: countSchema(LIMITS.maxFetchedJobs).nullable(),

  normalized: countSchema(LIMITS.maxJobs),

  rejected: countSchema(LIMITS.maxFetchedJobs),

  duplicates: countSchema(LIMITS.maxFetchedJobs),
});

/**
 * Verify that fetched jobs partition into normalized, rejected and duplicate
 * records.
 */
function areExecutionCountsConsistent(counts: SourceExecutionCounts): boolean {
  const { fetched, normalized, rejected, duplicates } = counts;

  if (duplicates > 0 && normalized === 0) {
    return false;
  }

  if (fetched === null) {
    return normalized === 0 && rejected === 0 && duplicates === 0;
  }

  return fetched === normalized + rejected + duplicates;
}

/** Check whether the reported outcome is possible for these counters. */
function areStatusCountsConsistent(
  status: z.infer<typeof completionStatusSchema>,
  counts: SourceExecutionCounts,
): boolean {
  const { fetched, normalized, rejected } = counts;

  switch (status) {
    case 'SUCCESS':
      return fetched !== null && rejected === 0;

    case 'PARTIAL':
      return fetched !== null && normalized > 0 && rejected > 0;

    case 'FAILED':
      return normalized === 0 && (fetched === null || rejected > 0);
  }
}

// ================================================
// Source execution wire contract.
// ================================================

/**
 * Check timing, source ownership, unique IDs, failure indices and execution totals
 * together.
 */
export const apiSourceExecutionSchema = z
  .strictObject({
    source: sourceSchema,
    status: completionStatusSchema,

    startedAt: timestampSchema,
    finishedAt: timestampSchema,

    durationMs: durationSchema,

    counts: apiExecutionCountsSchema,

    jobs: z.array(apiJobSchema).max(LIMITS.maxJobs),

    issues: z.array(apiExecutionIssueSchema).max(LIMITS.maxIssues),
  })
  .superRefine((result, ctx) => {
    const { source, status, counts, jobs, issues } = result;

    function issue(path: (string | number)[], message: string): void {
      ctx.addIssue({
        code: 'custom',
        path,
        message,
      });
    }

    if (Date.parse(result.finishedAt) < Date.parse(result.startedAt)) {
      issue(['finishedAt'], 'Execution cannot finish before it starts');
    }

    if (!areExecutionCountsConsistent(counts)) {
      issue(['counts'], 'Invalid execution counters');
    }

    if (!areStatusCountsConsistent(status, counts)) {
      issue(['status'], 'Invalid execution status counters');
    }

    if (counts.normalized !== jobs.length) {
      issue(
        ['counts', 'normalized'],
        'Normalized count does not match jobs length',
      );
    }

    const externalIds = new Set<string>();

    jobs.forEach((job, index) => {
      if (job.source !== source) {
        issue(['jobs', index, 'source'], 'Job source mismatch');
      }

      if (externalIds.has(job.externalId)) {
        issue(['jobs', index, 'externalId'], 'Duplicate external ID');
      }

      externalIds.add(job.externalId);
    });

    const { fetched, rejected } = counts;

    if (fetched === null) {
      if (issues.length !== 1) {
        issue(['issues'], 'Expected one execution issue');
      }

      issues.forEach((item, index) => {
        if (
          !['FETCH', 'EXECUTE'].includes(item.stage) ||
          item.rawIndex !== undefined
        ) {
          issue(['issues', index], 'Invalid issue for failed execution');
        }
      });
    } else {
      if (issues.length !== rejected) {
        issue(['issues'], 'Rejected count does not match issues length');
      }

      const rejectedIndexes = new Set<number>();

      issues.forEach((item, index) => {
        if (!['NORMALIZE', 'VALIDATE'].includes(item.stage)) {
          issue(['issues', index, 'stage'], 'Invalid issue stage');
        }

        const rawIndex = item.rawIndex;

        if (rawIndex === undefined || rawIndex >= fetched) {
          issue(['issues', index, 'rawIndex'], 'Invalid rejected job index');

          return;
        }

        if (rejectedIndexes.has(rawIndex)) {
          issue(['issues', index, 'rawIndex'], 'Duplicate rejected job index');
        }

        rejectedIndexes.add(rawIndex);
      });
    }

    if (status === 'SUCCESS' && issues.length !== 0) {
      issue(['issues'], 'SUCCESS cannot contain issues');
    }

    if (status === 'FAILED' && issues.length === 0) {
      issue(['issues'], 'FAILED requires execution issues');
    }
  });

// ================================================
// Request schemas.
// ================================================

/** Bind the idempotency key, trigger and requested source to a lease token. */
export const acquireScrapeRunSchema = z.strictObject({
  requestId: z.uuid(),
  source: sourceSchema,
  trigger: scrapeTriggerSchema,
  leaseToken: leaseTokenSchema,
});

/** Accept only the current owner's lease token for renewal. */
export const heartbeatScrapeRunSchema = z.strictObject({
  leaseToken: leaseTokenSchema,
});

/** Validate the lease token and complete source result together. */
export const completeScrapeRunSchema = z.strictObject({
  leaseToken: leaseTokenSchema,
  result: apiSourceExecutionSchema,
});

// ================================================
// Sources response.
// ================================================

/** Validate source availability and timestamps supplied by the backend. */
export const backendSourceSchema = z.strictObject({
  name: sourceSchema,

  baseUrl: httpUrlSchema,

  isEnabled: z.boolean(),

  lastAttemptAt: timestampSchema.nullable(),

  lastSuccessAt: timestampSchema.nullable(),
});

/** Validate the backend registry and reject repeated source entries. */
export const sourcesResponseSchema = z.strictObject({
  sources: z.array(backendSourceSchema).refine(
    (sources) =>
      new Set(sources.map((source) => source.name)).size === sources.length,

    'Duplicate backend sources',
  ),
});

// ================================================
// Lease responses.
// ================================================

const heartbeatIntervalSchema = z.number().int().min(5).max(1200);

/** Validate the acquired run, expiry, renewal cadence and replay flag. */
export const leaseAcquisitionResultSchema = z
  .strictObject({
    runId: scrapeRunIdSchema,

    requestId: z.uuid(),

    source: sourceSchema,

    startedAt: timestampSchema,

    leaseExpiresAt: timestampSchema,

    heartbeatIntervalSeconds: heartbeatIntervalSchema,
    recentExternalIds: z.array(z.string().min(1)).max(5000).optional(),

    replayed: z.boolean(),
  })
  .refine(
    (result) =>
      Date.parse(result.leaseExpiresAt) > Date.parse(result.startedAt),

    {
      path: ['leaseExpiresAt'],
      message: 'Lease must expire after execution starts',
    },
  );

/** Validate the lease renewal response for a running source. */
export const leaseHeartbeatResultSchema = z.strictObject({
  runId: scrapeRunIdSchema,

  leaseExpiresAt: timestampSchema,

  heartbeatIntervalSeconds: heartbeatIntervalSchema,
});

// ================================================
// Completion response.
// ================================================

/** Require created, updated and skipped counts to add up to the number found. */
export const jobPersistenceResultSchema = z
  .strictObject({
    jobsFound: countSchema(LIMITS.maxJobs),

    jobsCreated: countSchema(LIMITS.maxJobs),

    jobsUpdated: countSchema(LIMITS.maxJobs),

    jobsSkipped: countSchema(LIMITS.maxJobs),
  })
  .refine(
    (counts) =>
      counts.jobsFound ===
      counts.jobsCreated + counts.jobsUpdated + counts.jobsSkipped,

    'Invalid persistence counters',
  );

/**
 * Verify that completion timing and database totals agree with the execution
 * counters.
 */
export const ingestionCompletionResultSchema = z
  .strictObject({
    runId: scrapeRunIdSchema,

    requestId: z.uuid(),

    source: sourceSchema,

    status: completionStatusSchema,

    startedAt: timestampSchema,
    finishedAt: timestampSchema,

    durationMs: durationSchema,

    counts: apiExecutionCountsSchema,

    persistence: jobPersistenceResultSchema,

    replayed: z.boolean(),
  })
  .superRefine((result, ctx) => {
    if (Date.parse(result.finishedAt) < Date.parse(result.startedAt)) {
      ctx.addIssue({
        code: 'custom',
        path: ['finishedAt'],
        message: 'Invalid completion timestamps',
      });
    }

    if (
      !areExecutionCountsConsistent(result.counts) ||
      !areStatusCountsConsistent(result.status, result.counts)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['counts'],
        message: 'Invalid completion execution counters',
      });
    }

    if (result.persistence.jobsFound !== result.counts.normalized) {
      ctx.addIssue({
        code: 'custom',
        path: ['persistence', 'jobsFound'],
        message: 'Persistence count does not match normalized count',
      });
    }
  });
