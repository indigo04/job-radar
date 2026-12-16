/** Untrusted environment values for lease timing, in seconds. */
export interface LeaseConfigInput {
  readonly ttlSeconds?: unknown;
  readonly heartbeatSeconds?: unknown;
  readonly maxLifetimeSeconds?: unknown;
}

/** Validated lease duration, renewal cadence and maximum run lifetime in seconds. */
export interface LeaseConfig {
  readonly ttlSeconds: number;
  readonly heartbeatSeconds: number;
  readonly maxLifetimeSeconds: number;
}

/**
 * Apply the default only when absent and enforce decimal syntax and inclusive
 * bounds.
 */
function parseSeconds(
  value: unknown,
  fallback: number,
  name: string,
  min: number,
  max: number,
): number {
  const input = value === undefined ? String(fallback) : value;

  if (typeof input !== 'string' || !/^\d+$/u.test(input.trim())) {
    throw new Error(`${name} must be an integer`);
  }

  const seconds = Number(input.trim());

  if (!Number.isSafeInteger(seconds) || seconds < min || seconds > max) {
    throw new Error(`${name} must be between ${min} and ${max}`);
  }

  return seconds;
}

/**
 * Require room for three heartbeat intervals per lease and at least one full lease
 * per run.
 */
export function parseLeaseConfig(input: LeaseConfigInput): LeaseConfig {
  const ttlSeconds = parseSeconds(
    input.ttlSeconds,
    300,
    'SCRAPE_LEASE_TTL_SECONDS',
    30,
    3600,
  );

  const heartbeatSeconds = parseSeconds(
    input.heartbeatSeconds,
    60,
    'SCRAPE_LEASE_HEARTBEAT_SECONDS',
    5,
    1200,
  );

  const maxLifetimeSeconds = parseSeconds(
    input.maxLifetimeSeconds,
    1800,
    'SCRAPE_LEASE_MAX_LIFETIME_SECONDS',
    30,
    86400,
  );

  if (heartbeatSeconds * 3 > ttlSeconds) {
    throw new Error('Lease heartbeat must not exceed one third of TTL');
  }

  if (maxLifetimeSeconds < ttlSeconds) {
    throw new Error('Maximum lease lifetime must be at least TTL');
  }

  return Object.freeze({
    ttlSeconds,
    heartbeatSeconds,
    maxLifetimeSeconds,
  });
}
