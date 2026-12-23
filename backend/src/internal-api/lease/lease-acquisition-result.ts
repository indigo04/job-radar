import type { JobSource } from '../../generated/prisma/client.js';

/**
 * Active run identity, lease expiry and heartbeat interval for a new or replayed
 * request.
 */
export interface LeaseAcquisitionResult {
  readonly runId: string;

  readonly requestId: string;

  readonly source: JobSource;

  readonly startedAt: string;

  readonly leaseExpiresAt: string;

  readonly heartbeatIntervalSeconds: number;

  /** Active details fetched recently for the same provider. Omitted on manual refreshes. */
  readonly recentExternalIds?: string[];

  readonly replayed: boolean;
}
