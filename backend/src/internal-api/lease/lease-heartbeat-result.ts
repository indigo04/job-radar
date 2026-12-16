/** Renewal response expressed in ISO time and heartbeat seconds. */
export interface LeaseHeartbeatResult {
  readonly runId: string;

  readonly leaseExpiresAt: string;

  readonly heartbeatIntervalSeconds: number;
}
