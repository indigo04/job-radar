import type { LeaseConfig } from './lease.config.js';

/** Start time and nullable expiry used to evaluate lease ownership. */
export interface LeaseWindow {
  readonly startedAt: Date;
  readonly leaseExpiresAt: Date | null;
}

/** Calculate the absolute lifetime cap, which heartbeats cannot extend. */
export function calculateLeaseDeadline(
  startedAt: Date,
  config: LeaseConfig,
): Date {
  return new Date(startedAt.getTime() + config.maxLifetimeSeconds * 1000);
}

/** Limit the first lease period to the configured maximum lifetime. */
export function calculateInitialLeaseExpiresAt(
  startedAt: Date,
  config: LeaseConfig,
): Date {
  return new Date(
    Math.min(
      startedAt.getTime() + config.ttlSeconds * 1000,

      calculateLeaseDeadline(startedAt, config).getTime(),
    ),
  );
}

/**
 * Check a half-open interval. Both the lease expiry and absolute deadline are
 * exclusive.
 */
export function isLeaseActive(
  lease: LeaseWindow,
  now: Date,
  config: LeaseConfig,
): boolean {
  if (lease.leaseExpiresAt === null) {
    return false;
  }

  const nowMs = now.getTime();

  const deadline = calculateLeaseDeadline(lease.startedAt, config).getTime();

  return (
    nowMs >= lease.startedAt.getTime() &&
    nowMs < lease.leaseExpiresAt.getTime() &&
    nowMs < deadline
  );
}

/** Extend an active lease without shortening it or reviving an expired owner. */
export function calculateRenewedLeaseExpiresAt(
  lease: LeaseWindow,
  now: Date,
  config: LeaseConfig,
): Date | null {
  if (lease.leaseExpiresAt === null || !isLeaseActive(lease, now, config)) {
    return null;
  }

  const candidate = now.getTime() + config.ttlSeconds * 1000;

  const deadline = calculateLeaseDeadline(lease.startedAt, config).getTime();

  return new Date(
    Math.min(Math.max(lease.leaseExpiresAt.getTime(), candidate), deadline),
  );
}
