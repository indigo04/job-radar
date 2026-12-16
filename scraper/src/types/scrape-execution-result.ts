import type { JobSource } from '../common/enums/job.enums.js';

import type { ScrapeTrigger } from './scrape-options.js';

import type {
  SourceExecutionResult,
  SourceExecutionStatus,
} from './source-execution-result.js';

/**
 * Aggregate source outcomes and job totals, with unknown fetch counts tracked
 * separately.
 */
export interface ScrapeExecutionCounts {
  readonly sources: {
    readonly requested: number;
    readonly success: number;
    readonly partial: number;
    readonly failed: number;
    readonly skipped: number;
  };

  readonly jobs: {
    readonly knownFetched: number;
    readonly sourcesWithoutFetchCount: number;

    readonly normalized: number;
    readonly rejected: number;
    readonly duplicates: number;
  };
}

/** Ordered source results with run-level timing, trigger, counts and status. */
export interface ScrapeExecutionResult {
  readonly trigger: ScrapeTrigger;

  readonly status: SourceExecutionStatus;

  readonly startedAt: string;
  readonly finishedAt: string;
  readonly durationMs: number;

  readonly sources: readonly JobSource[];

  readonly sourceResults: readonly SourceExecutionResult[];

  readonly counts: ScrapeExecutionCounts;
}
