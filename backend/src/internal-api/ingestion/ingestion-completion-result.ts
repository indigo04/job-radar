import type { JobSource } from '../../generated/prisma/client.js';

import type { JobPersistenceResult } from './job-persistence-result.js';

import type { SourceExecution } from '../schemas/source-execution.schema.js';

/**
 * Committed run timing, execution counters and original write totals, including
 * replays.
 */
export interface IngestionCompletionResult {
  readonly runId: string;

  readonly requestId: string;

  readonly source: JobSource;

  readonly status: 'SUCCESS' | 'PARTIAL' | 'FAILED';

  readonly startedAt: string;

  readonly finishedAt: string;

  readonly durationMs: number;

  readonly counts: SourceExecution['counts'];

  readonly persistence: JobPersistenceResult;

  readonly replayed: boolean;
}
