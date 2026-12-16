import { describe, expect, it } from 'vitest';

import { hashLeaseToken, verifyLeaseToken } from './lease-token.js';

const TOKEN = 'a'.repeat(64);

const EXPECTED_HASH =
  'ffe054fe7ae0cb6dc65c3af9b61d5209f' + '439851db43d0ba5997337df154668eb';

describe('Lease token utilities', () => {
  it('produces a deterministic SHA-256 hash', () => {
    expect(hashLeaseToken(TOKEN)).toBe(EXPECTED_HASH);
  });

  it('accepts the correct lease token', () => {
    expect(verifyLeaseToken(TOKEN, EXPECTED_HASH)).toBe(true);
  });

  it('rejects an incorrect lease token', () => {
    expect(verifyLeaseToken('b'.repeat(64), EXPECTED_HASH)).toBe(false);
  });

  it.each(['', 'a'.repeat(63), 'A'.repeat(64), 'g'.repeat(64)])(
    'rejects malformed token "%s"',
    (token) => {
      expect(() => hashLeaseToken(token)).toThrow('Invalid lease token format');

      expect(verifyLeaseToken(token, EXPECTED_HASH)).toBe(false);
    },
  );

  it.each(['', 'a'.repeat(63), 'g'.repeat(64)])(
    'rejects malformed stored hash "%s"',
    (hash) => {
      expect(verifyLeaseToken(TOKEN, hash)).toBe(false);
    },
  );
});
