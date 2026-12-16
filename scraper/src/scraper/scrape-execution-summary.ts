import type {
  SourceExecutionResult,
  SourceExecutionStatus,
} from '../types/source-execution-result.js';

import type { ScrapeExecutionCounts } from '../types/scrape-execution-result.js';

/** Aggregate source outcomes while keeping unknown fetch totals separate from zero. */
export function summarizeSourceResults(
  results: readonly SourceExecutionResult[],
): ScrapeExecutionCounts {
  const sources = {
    requested: results.length,
    success: 0,
    partial: 0,
    failed: 0,
    skipped: 0,
  };

  const jobs = {
    knownFetched: 0,
    sourcesWithoutFetchCount: 0,
    normalized: 0,
    rejected: 0,
    duplicates: 0,
  };

  for (const result of results) {
    switch (result.status) {
      case 'SUCCESS':
        sources.success++;
        break;

      case 'PARTIAL':
        sources.partial++;
        break;

      case 'FAILED':
        sources.failed++;
        break;

      case 'SKIPPED':
        sources.skipped++;
        break;
    }

    const counts = result.counts;

    if (counts.fetched === null) {
      jobs.sourcesWithoutFetchCount++;
    } else {
      jobs.knownFetched += counts.fetched;
    }

    jobs.normalized += counts.normalized;
    jobs.rejected += counts.rejected;
    jobs.duplicates += counts.duplicates;
  }

  return {
    sources,
    jobs,
  };
}

/**
 * Distinguish empty or skipped runs, total failure, complete success and mixed
 * outcomes.
 */
export function resolveScrapeExecutionStatus(
  counts: ScrapeExecutionCounts['sources'],
): SourceExecutionStatus {
  const { requested, success, partial, failed, skipped } = counts;

  if (requested === 0 || skipped === requested) {
    return 'SKIPPED';
  }

  if (success === requested) {
    return 'SUCCESS';
  }

  if (success === 0 && partial === 0 && failed > 0) {
    return 'FAILED';
  }

  return 'PARTIAL';
}
