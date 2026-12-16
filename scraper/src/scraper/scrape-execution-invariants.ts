import type { JobSource } from '../common/enums/job.enums.js';

import type { SourceExecutionResult } from '../types/source-execution-result.js';

/** Signal that a source result cannot be safely summarized or submitted. */
export class ExecutionInvariantError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ExecutionInvariantError';
  }
}

/** Reject an inconsistent execution result with the corresponding invariant message. */
function ensure(condition: boolean, message: string): asserts condition {
  if (!condition) {
    throw new ExecutionInvariantError(message);
  }
}

/** Accept only nonnegative safe integers for execution counters. */
function isValidCount(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

/**
 * Check ownership, job uniqueness, totals, rejection indices and status before
 * aggregation.
 */
export function assertSourceExecutionResult(
  result: SourceExecutionResult,
  expectedSource: JobSource,
): void {
  const { counts, jobs, issues, status } = result;

  const { fetched, normalized, rejected, duplicates } = counts;

  ensure(result.source === expectedSource, 'Execution result source mismatch');

  ensure(
    [normalized, rejected, duplicates].every(isValidCount),
    'Invalid execution counters',
  );

  ensure(
    Number.isFinite(result.durationMs) && result.durationMs >= 0,
    'Invalid execution duration',
  );

  ensure(
    normalized === jobs.length,
    'Normalized count does not match jobs length',
  );

  ensure(
    jobs.every((job) => job.source === expectedSource),
    'Job source mismatch in execution result',
  );

  ensure(
    new Set(jobs.map((job) => job.externalId)).size === jobs.length,
    'Duplicate external IDs in execution result',
  );

  if (fetched === null) {
    ensure(
      normalized === 0 && rejected === 0 && duplicates === 0,
      'Unknown fetch count requires zero job counters',
    );
  } else {
    ensure(isValidCount(fetched), 'Invalid fetched count');

    ensure(
      fetched === normalized + rejected + duplicates,
      'Fetched count does not match job counters',
    );

    ensure(
      issues.length === rejected,
      'Rejected count does not match issues length',
    );

    const rawIndexes = new Set<number>();

    for (const issue of issues) {
      ensure(
        issue.stage === 'NORMALIZE' || issue.stage === 'VALIDATE',
        'Invalid issue stage for fetched jobs',
      );

      const index = issue.rawIndex;

      ensure(
        index !== undefined && isValidCount(index) && index < fetched,
        'Invalid rejected job index',
      );

      ensure(!rawIndexes.has(index), 'Duplicate rejected job index');

      rawIndexes.add(index);
    }
  }

  switch (status) {
    case 'SUCCESS':
      ensure(
        fetched !== null && rejected === 0 && issues.length === 0,
        'Invalid SUCCESS result',
      );
      break;

    case 'PARTIAL':
      ensure(
        fetched !== null && normalized > 0 && rejected > 0,
        'Invalid PARTIAL result',
      );
      break;

    case 'FAILED':
      ensure(
        normalized === 0 &&
          issues.length > 0 &&
          (fetched === null || rejected > 0),
        'Invalid FAILED result',
      );
      break;

    case 'SKIPPED':
      ensure(fetched === null && issues.length === 0, 'Invalid SKIPPED result');
      break;

    default:
      throw new ExecutionInvariantError('Unknown execution status');
  }
}
