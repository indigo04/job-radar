import type { JobSource } from '../common/enums/job.enums.js';

import type { NormalizedJob } from '../common/schemas/normalized-job.schema.js';

/** Outcome of a source attempt, including cases skipped before fetching. */
export type SourceExecutionStatus =
  'SUCCESS' | 'PARTIAL' | 'FAILED' | 'SKIPPED';

/** Processing phase used to classify a failure. */
export type SourceExecutionStage =
  'FETCH' | 'NORMALIZE' | 'VALIDATE' | 'EXECUTE';

/** Why a provider was not executed by the local orchestrator. */
export type SourceSkipReason =
  | 'DISABLED'
  | 'NOT_REGISTERED'
  | 'OVERLAPPING_RUN'
  | 'FRESH'
  | 'RECENT_ATTEMPT';

/** Stable failure identifier suitable for aggregation without raw exception details. */
export type SourceExecutionErrorCode =
  | 'HTTP_FORBIDDEN'
  | 'HTTP_RATE_LIMITED'
  | 'HTTP_ERROR'
  | 'NETWORK_TIMEOUT'
  | 'NETWORK_ERROR'
  | 'FETCH_FAILED'
  | 'INVALID_RAW_COLLECTION'
  | 'NORMALIZATION_FAILED'
  | 'INVALID_NORMALIZED_JOB'
  | 'SOURCE_MISMATCH'
  | 'EXECUTION_FAILED'
  | 'RESULT_INVARIANT_VIOLATION';

/** Classified problem with an optional raw record index or HTTP response code. */
export interface SourceExecutionIssue {
  readonly stage: SourceExecutionStage;
  readonly code: SourceExecutionErrorCode;
  readonly message: string;

  readonly rawIndex?: number;
  readonly httpStatus?: number;
}

/** Raw fetch total and its partition into accepted, rejected and duplicate jobs. */
export interface SourceExecutionCounts {
  readonly fetched: number | null;
  readonly normalized: number;
  readonly rejected: number;
  readonly duplicates: number;
}

/** Shared identity, timing and counters for a single source attempt. */
interface SourceExecutionBase {
  readonly source: JobSource;

  readonly startedAt: string;
  readonly finishedAt: string;
  readonly durationMs: number;

  readonly counts: SourceExecutionCounts;

  readonly jobs: readonly NormalizedJob[];
  readonly issues: readonly SourceExecutionIssue[];
}

/** Discriminated source outcome carrying jobs, issues or a skip reason as applicable. */
export type SourceExecutionResult =
  | (SourceExecutionBase & {
      readonly status: 'SUCCESS' | 'PARTIAL';
    })
  | (SourceExecutionBase & {
      readonly status: 'FAILED';
      readonly jobs: readonly [];
    })
  | (SourceExecutionBase & {
      readonly status: 'SKIPPED';
      readonly jobs: readonly [];
      readonly skipReason: SourceSkipReason;
    });
