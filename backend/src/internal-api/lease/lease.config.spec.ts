import { describe, expect, it } from 'vitest';

import { parseLeaseConfig, type LeaseConfigInput } from './lease.config.js';

describe('parseLeaseConfig', () => {
  it('uses default configuration', () => {
    expect(parseLeaseConfig({})).toEqual({
      ttlSeconds: 300,
      heartbeatSeconds: 60,
      maxLifetimeSeconds: 1800,
    });
  });

  it('parses explicit configuration', () => {
    expect(
      parseLeaseConfig({
        ttlSeconds: '600',
        heartbeatSeconds: '120',
        maxLifetimeSeconds: '3600',
      }),
    ).toEqual({
      ttlSeconds: 600,
      heartbeatSeconds: 120,
      maxLifetimeSeconds: 3600,
    });
  });

  it('returns immutable configuration', () => {
    expect(Object.isFrozen(parseLeaseConfig({}))).toBe(true);
  });

  const invalidCases: [LeaseConfigInput, string][] = [
    [{ ttlSeconds: '0' }, 'SCRAPE_LEASE_TTL_SECONDS'],
    [{ ttlSeconds: '3601' }, 'SCRAPE_LEASE_TTL_SECONDS'],
    [{ ttlSeconds: '1e2' }, 'SCRAPE_LEASE_TTL_SECONDS'],
    [{ ttlSeconds: '' }, 'SCRAPE_LEASE_TTL_SECONDS'],
    [{ ttlSeconds: '30.5' }, 'SCRAPE_LEASE_TTL_SECONDS'],
    [{ heartbeatSeconds: '4' }, 'SCRAPE_LEASE_HEARTBEAT_SECONDS'],
    [{ heartbeatSeconds: '1201' }, 'SCRAPE_LEASE_HEARTBEAT_SECONDS'],
    [{ maxLifetimeSeconds: '86401' }, 'SCRAPE_LEASE_MAX_LIFETIME_SECONDS'],
  ];

  it.each(invalidCases)(
    'rejects invalid configuration %j',
    (input, variable) => {
      expect(() => parseLeaseConfig(input)).toThrow(variable);
    },
  );

  it('rejects heartbeat exceeding one third of TTL', () => {
    expect(() =>
      parseLeaseConfig({
        ttlSeconds: '300',
        heartbeatSeconds: '101',
      }),
    ).toThrow('Lease heartbeat must not exceed one third of TTL');
  });

  it('rejects maximum lifetime shorter than TTL', () => {
    expect(() =>
      parseLeaseConfig({
        ttlSeconds: '300',
        maxLifetimeSeconds: '299',
      }),
    ).toThrow('Maximum lease lifetime must be at least TTL');
  });
});
