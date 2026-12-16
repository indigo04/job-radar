import { expect, it } from 'vitest';
import { isRetryableError, parseRetryAfter } from './retry.js';
it('accepts delta seconds and clamps past dates without treating garbage as a delay', () => {
  const now = Date.UTC(2026, 0, 1);
  expect(parseRetryAfter(2, now)).toBe(2000);
  expect(parseRetryAfter('  ', now)).toBeUndefined();
  expect(parseRetryAfter('invalid', now)).toBeUndefined();
  expect(parseRetryAfter(new Date(now + 4000).toUTCString(), now)).toBe(4000);
  expect(parseRetryAfter(new Date(now - 1000).toUTCString(), now)).toBe(0);
});

it('does not infer retryability from an arbitrary error with a status code', () => {
  expect(isRetryableError({ response: { status: 503 } })).toBe(false);
});
