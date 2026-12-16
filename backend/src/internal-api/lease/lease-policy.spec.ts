import { describe, expect, it } from 'vitest';

import { parseLeaseConfig } from './lease.config.js';

import {
  calculateLeaseDeadline,
  calculateInitialLeaseExpiresAt,
  calculateRenewedLeaseExpiresAt,
  isLeaseActive,
  type LeaseWindow,
} from './lease-policy.js';

const config = parseLeaseConfig({});

const BASE_TIME = Date.parse('2026-12-08T12:00:00.000Z');

function at(seconds: number): Date {
  return new Date(BASE_TIME + seconds * 1000);
}

describe('Lease expiration policy', () => {
  it('calculates initial expiry and absolute deadline', () => {
    expect(calculateInitialLeaseExpiresAt(at(0), config)).toEqual(at(300));

    expect(calculateLeaseDeadline(at(0), config)).toEqual(at(1800));
  });

  it('extends an active lease from current database time', () => {
    const lease = {
      startedAt: at(0),
      leaseExpiresAt: at(300),
    };

    expect(isLeaseActive(lease, at(60), config)).toBe(true);

    expect(calculateRenewedLeaseExpiresAt(lease, at(60), config)).toEqual(
      at(360),
    );
  });

  it('caps renewal at maximum lifetime', () => {
    const lease = {
      startedAt: at(0),
      leaseExpiresAt: at(1750),
    };

    expect(calculateRenewedLeaseExpiresAt(lease, at(1700), config)).toEqual(
      at(1800),
    );
  });

  it('does not shorten an existing active lease', () => {
    const lease = {
      startedAt: at(0),
      leaseExpiresAt: at(350),
    };

    expect(calculateRenewedLeaseExpiresAt(lease, at(20), config)).toEqual(
      at(350),
    );
  });

  const inactiveCases: [string, LeaseWindow, Date][] = [
    [
      'missing expiration',
      {
        startedAt: at(0),
        leaseExpiresAt: null,
      },
      at(60),
    ],
    [
      'exact expiration boundary',
      {
        startedAt: at(0),
        leaseExpiresAt: at(300),
      },
      at(300),
    ],
    [
      'expired lease',
      {
        startedAt: at(0),
        leaseExpiresAt: at(300),
      },
      at(301),
    ],
    [
      'maximum lifetime reached',
      {
        startedAt: at(0),
        leaseExpiresAt: at(1900),
      },
      at(1800),
    ],
    [
      'database clock before start time',
      {
        startedAt: at(0),
        leaseExpiresAt: at(300),
      },
      at(-1),
    ],
  ];

  it.each(inactiveCases)('rejects renewal: %s', (_name, lease, now) => {
    expect(isLeaseActive(lease, now, config)).toBe(false);

    expect(calculateRenewedLeaseExpiresAt(lease, now, config)).toBeNull();
  });
});
