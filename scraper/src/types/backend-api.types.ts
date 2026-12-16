import type { z } from 'zod';

import type {
  acquireScrapeRunSchema,
  heartbeatScrapeRunSchema,
  backendSourceSchema,
  sourcesResponseSchema,
  leaseAcquisitionResultSchema,
  leaseHeartbeatResultSchema,
  jobPersistenceResultSchema,
  ingestionCompletionResultSchema,
} from '../backend-api/backend-api.schemas.js';

import type { SourceExecutionResult } from './source-execution-result.js';

/** Source result eligible for backend completion, excluding local skips. */
export type CompletableSourceExecution = Exclude<
  SourceExecutionResult,
  { status: 'SKIPPED' }
>;

/** Source, trigger, client request ID and token for an acquisition attempt. */
export type AcquireScrapeRunInput = z.infer<typeof acquireScrapeRunSchema>;

/** Proof of ownership sent when extending a running lease. */
export type HeartbeatScrapeRunInput = z.infer<typeof heartbeatScrapeRunSchema>;

/** Lease credentials paired with a terminal execution payload. */
export interface CompleteScrapeRunInput {
  readonly leaseToken: string;

  readonly result: CompletableSourceExecution;
}

/** Registry status and timestamps used to decide whether a provider needs collection. */
export type BackendSource = z.infer<typeof backendSourceSchema>;

/** Source registry returned by the internal API. */
export type SourcesResponse = z.infer<typeof sourcesResponseSchema>;

/**
 * Active run identity, lease expiry and heartbeat interval for a new or replayed
 * request.
 */
export type LeaseAcquisitionResult = z.infer<
  typeof leaseAcquisitionResultSchema
>;

/** Renewal response expressed in ISO time and heartbeat seconds. */
export type LeaseHeartbeatResult = z.infer<typeof leaseHeartbeatResultSchema>;

/** Partition observed jobs into newly created, updated and unchanged records. */
export type JobPersistenceResult = z.infer<typeof jobPersistenceResultSchema>;

/**
 * Committed run timing, execution counters and original write totals, including
 * replays.
 */
export type IngestionCompletionResult = z.infer<
  typeof ingestionCompletionResultSchema
>;
