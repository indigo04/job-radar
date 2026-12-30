import {
  publicationRequest,
  publicationTargets,
  publicationReport,
  publicationReceipt,
  type PublicationSource,
  type PublicationReport,
} from './publication-check.schema.js';
import { Inject, Injectable } from '@nestjs/common';
import type { z } from 'zod';

import type {
  AcquireScrapeRunInput,
  CompleteScrapeRunInput,
  HeartbeatScrapeRunInput,
  IngestionCompletionResult,
  LeaseAcquisitionResult,
  LeaseHeartbeatResult,
  SourcesResponse,
} from '../types/backend-api.types.js';
import type { SourceExecutionCounts } from '../types/source-execution-result.js';
import {
  BackendApiTransportService,
  type BackendApiRequest,
} from './backend-api-transport.service.js';
import { delay } from '../common/utils/delay.js';
import { BackendApiError } from './backend-api.errors.js';
import {
  acquireScrapeRunSchema,
  completeScrapeRunSchema,
  heartbeatScrapeRunSchema,
  ingestionCompletionResultSchema,
  leaseAcquisitionResultSchema,
  leaseHeartbeatResultSchema,
  scrapeRunIdSchema,
  sourcesResponseSchema,
} from './backend-api.schemas.js';

/** Snapshot validated input before I/O and keep credentials out of validation errors. */
function parseRequest<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw new BackendApiError({ kind: 'INVALID_REQUEST' });
  }
  return parsed.data;
}

/**
 * Compare counters numerically because JSON encodes negative zero as zero.
 * A missing fetch total (null) must remain distinct from an empty collection.
 */
function sameCounts(
  left: SourceExecutionCounts,
  right: SourceExecutionCounts,
): boolean {
  return (
    left.fetched === right.fetched &&
    left.normalized === right.normalized &&
    left.rejected === right.rejected &&
    left.duplicates === right.duplicates
  );
}

const RETRYABLE_HTTP = new Set([408, 429, 500, 502, 503, 504]);
const BACKOFF_MS = [250, 500] as const;

/** Respect the server's delay within a five-second budget for a single retry. */
function retryDelay(error: unknown, backoffMs: number): number | undefined {
  if (!(error instanceof BackendApiError)) return undefined;
  const failure = error.failure;
  let minimum = 0;
  if (failure.kind === 'HTTP') {
    if (!RETRYABLE_HTTP.has(failure.status)) return undefined;
    if (failure.status === 429 && failure.retryAfterMs === undefined)
      return undefined;
    minimum = failure.retryAfterMs ?? 0;
    if (minimum > 5000) return undefined;
  } else if (failure.kind !== 'TIMEOUT' && failure.kind !== 'NETWORK') {
    return undefined;
  }
  return Math.max(minimum, backoffMs + Math.floor(Math.random() * 100));
}

/** Validate internal API exchanges and replay a single validated snapshot per operation. */
@Injectable()
export class BackendApiClientService {
  constructor(
    @Inject(BackendApiTransportService)
    private readonly transport: Pick<BackendApiTransportService, 'request'>,
  ) {}

  /** Give a transient error two bounded retries. Surface the final attempt unchanged. */
  private async request<T>(
    request: BackendApiRequest,
    schema: z.ZodType<T>,
  ): Promise<T> {
    for (const backoff of BACKOFF_MS) {
      try {
        return await this.transport.request(request, schema);
      } catch (error) {
        const waitMs = retryDelay(error, backoff);
        if (waitMs === undefined) throw error;
        await delay(waitMs);
      }
    }
    return this.transport.request(request, schema);
  }

  /** Request a bounded set of immutable page snapshots. */
  duePublications(source: PublicationSource) {
    return this.request(
      { operation: 'due', body: parseRequest(publicationRequest, { source }) },
      publicationTargets,
    );
  }

  /** Safe to retry because each applied check invalidates its own snapshot. */
  reportPublications(report: PublicationReport) {
    return this.request(
      { operation: 'report', body: parseRequest(publicationReport, report) },
      publicationReceipt,
    );
  }

  /** Return the full registry, including disabled providers and nullable timestamps. */
  getSources(): Promise<SourcesResponse> {
    return this.request({ operation: 'sources' }, sourcesResponseSchema);
  }

  /** Acquire or replay a lease for the caller's source and idempotency key. */
  async acquire(input: AcquireScrapeRunInput): Promise<LeaseAcquisitionResult> {
    const body = parseRequest(acquireScrapeRunSchema, input);
    const lease = await this.request(
      { operation: 'acquire', body },
      leaseAcquisitionResultSchema,
    );

    // PostgreSQL returns the request UUID in its canonical lowercase form.
    if (
      lease.requestId.toLowerCase() !== body.requestId.toLowerCase() ||
      lease.source !== body.source
    ) {
      throw new BackendApiError({ kind: 'INVALID_RESPONSE' });
    }
    return lease;
  }

  /** Renew the specified lease with its original token and check the returned identity. */
  async heartbeat(
    runId: string,
    input: HeartbeatScrapeRunInput,
  ): Promise<LeaseHeartbeatResult> {
    const id = parseRequest(scrapeRunIdSchema, runId);
    const body = parseRequest(heartbeatScrapeRunSchema, input);
    const renewal = await this.request(
      { operation: 'heartbeat', runId: id, body },
      leaseHeartbeatResultSchema,
    );
    if (renewal.runId !== id) {
      throw new BackendApiError({ kind: 'INVALID_RESPONSE' });
    }
    return renewal;
  }

  /**
   * Submit a terminal result and accept both fresh and replayed acknowledgements.
   * The backend owns the run timestamps. Only the duration and execution counters
   * come from the scraper. Local skips cannot be submitted.
   */
  async complete(
    runId: string,
    input: CompleteScrapeRunInput,
  ): Promise<IngestionCompletionResult> {
    const id = parseRequest(scrapeRunIdSchema, runId);
    const body = parseRequest(completeScrapeRunSchema, input);
    const receipt = await this.request(
      { operation: 'complete', runId: id, body },
      ingestionCompletionResultSchema,
    );
    const { result } = body;
    if (
      receipt.runId !== id ||
      receipt.source !== result.source ||
      receipt.status !== result.status ||
      receipt.durationMs !== result.durationMs ||
      !sameCounts(receipt.counts, result.counts)
    ) {
      throw new BackendApiError({ kind: 'INVALID_RESPONSE' });
    }
    return receipt;
  }
}
