import { createHash, timingSafeEqual } from 'node:crypto';

/** Require 32 bytes encoded as exactly 64 lowercase hexadecimal characters. */
function isValidHex256(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length === 64 &&
    /^[a-f0-9]{64}$/u.test(value)
  );
}

/** Validate the token and hash its UTF-8 hexadecimal representation for storage. */
export function hashLeaseToken(token: string): string {
  if (!isValidHex256(token)) {
    throw new Error('Invalid lease token format');
  }

  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/** Reject invalid encodings and compare the stored digest in constant time. */
export function verifyLeaseToken(token: string, storedHash: string): boolean {
  if (!isValidHex256(token) || !isValidHex256(storedHash)) {
    return false;
  }

  const actualHash = Buffer.from(hashLeaseToken(token), 'hex');

  const expectedHash = Buffer.from(storedHash, 'hex');

  return timingSafeEqual(actualHash, expectedHash);
}
