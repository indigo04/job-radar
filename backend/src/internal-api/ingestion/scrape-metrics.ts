import { Logger } from '@nestjs/common';
import type { TracerService } from '@nestjs/observe';
import type { IngestionCompletionResult } from './ingestion-completion-result.js';

export type ScrapeMetrics = Pick<TracerService, 'counter' | 'summary'>;

/** Count committed source attempts only. Never send jobs, tokens or request IDs. */
export function recordCompletion(
  metrics: ScrapeMetrics,
  result: IngestionCompletionResult,
): void {
  if (result.replayed) return;
  try {
    metrics
      .counter('scrape_sources', { labels: ['source', 'status'] })
      .increment({ source: result.source, status: result.status });
    metrics.summary('scrape_duration_ms').observe(result.durationMs);
    metrics.counter('scrape_normalized').increment(result.counts.normalized);
    metrics.counter('scrape_rejected').increment(result.counts.rejected);
    metrics.counter('scrape_created').increment(result.persistence.jobsCreated);
  } catch {
    // A monitoring failure must never turn a committed write into a failed response.
    Logger.warn(
      'Could not record collection metrics',
      'TransactionalIngestionService',
    );
  }
}
