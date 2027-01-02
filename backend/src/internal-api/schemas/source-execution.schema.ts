import { z } from 'zod';

import { JobSource } from '../../generated/prisma/client.js';

import { INGESTION_LIMITS as LIMITS } from './ingestion.limits.js';

import { ingestionJobSchema } from './ingestion-job.schema.js';

export const issueCodeSchema = z.enum([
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
]);

/** Check issue details and consistency between HTTP codes and response status. */
export const sourceExecutionIssueSchema = z
  .strictObject({
    stage: z.enum(['FETCH', 'NORMALIZE', 'VALIDATE', 'EXECUTE']),

    code: issueCodeSchema,

    message: z
      .string()
      .max(LIMITS.issueMessageLength)
      .refine(
        (value) => !value.includes('\0') && !/\p{Surrogate}/u.test(value),
        'Invalid issue message',
      ),

    rawIndex: z
      .number()
      .int()
      .nonnegative()
      .max(LIMITS.maxFetchedJobs - 1)
      .optional(),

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

/** Set the inclusive maximum for a nonnegative integer counter. */
function jobCount(max: number) {
  return z.number().int().nonnegative().max(max);
}

/** Bound each counter while allowing an unknown fetch total. */
export const sourceExecutionCountsSchema = z.strictObject({
  fetched: jobCount(LIMITS.maxFetchedJobs).nullable(),

  normalized: jobCount(LIMITS.maxJobs),

  rejected: jobCount(LIMITS.maxFetchedJobs),

  duplicates: jobCount(LIMITS.maxFetchedJobs),
});

/**
 * Enforce source identity, unique jobs, balanced counts, valid rejection indices and
 * terminal status.
 */
export const sourceExecutionSchema = z
  .strictObject({
    source: z.enum(JobSource),

    status: z.enum(['SUCCESS', 'PARTIAL', 'FAILED']),

    startedAt: z.iso.datetime({
      offset: true,
    }),

    finishedAt: z.iso.datetime({
      offset: true,
    }),

    durationMs: z.number().int().nonnegative().max(LIMITS.maxDurationMs),

    counts: sourceExecutionCountsSchema,

    jobs: z.array(ingestionJobSchema).max(LIMITS.maxJobs),

    issues: z.array(sourceExecutionIssueSchema).max(LIMITS.maxIssues),
  })
  .superRefine((result, ctx) => {
    const { source, status, counts, jobs, issues } = result;

    const { fetched, normalized, rejected, duplicates } = counts;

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

    if (normalized !== jobs.length) {
      issue(
        ['counts', 'normalized'],
        'Normalized count does not match jobs length',
      );
    }

    const externalIds = new Set<string>();

    jobs.forEach((job, index) => {
      if (job.source !== source) {
        issue(
          ['jobs', index, 'source'],
          'Job source does not match execution source',
        );
      }

      if (externalIds.has(job.externalId)) {
        issue(['jobs', index, 'externalId'], 'Duplicate external ID');
      }

      externalIds.add(job.externalId);
    });

    if (duplicates > 0 && normalized === 0) {
      issue(
        ['counts', 'duplicates'],
        'Duplicates require at least one valid job',
      );
    }

    if (fetched === null) {
      if (normalized !== 0 || rejected !== 0 || duplicates !== 0) {
        issue(['counts'], 'Unknown fetch count requires zero job counters');
      }

      if (issues.length !== 1) {
        issue(['issues'], 'Failed execution must contain one execution issue');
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
      if (fetched !== normalized + rejected + duplicates) {
        issue(
          ['counts', 'fetched'],
          'Fetched count does not match job counters',
        );
      }

      if (issues.length !== rejected) {
        issue(['issues'], 'Rejected count does not match issues length');
      }

      const rejectedIndexes = new Set<number>();

      issues.forEach((item, index) => {
        if (!['NORMALIZE', 'VALIDATE'].includes(item.stage)) {
          issue(
            ['issues', index, 'stage'],
            'Invalid issue stage for fetched jobs',
          );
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

    switch (status) {
      case 'SUCCESS':
        if (fetched === null || rejected !== 0 || issues.length !== 0) {
          issue(['status'], 'Invalid SUCCESS result');
        }
        break;

      case 'PARTIAL':
        if (fetched === null || normalized === 0 || rejected === 0) {
          issue(['status'], 'Invalid PARTIAL result');
        }
        break;

      case 'FAILED':
        if (
          normalized !== 0 ||
          issues.length === 0 ||
          (fetched !== null && rejected === 0)
        ) {
          issue(['status'], 'Invalid FAILED result');
        }
        break;
    }
  });

/** Validated result for one source, excluding locally skipped runs. */
export type SourceExecution = z.infer<typeof sourceExecutionSchema>;
