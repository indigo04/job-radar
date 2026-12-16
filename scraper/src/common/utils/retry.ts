import { isAxiosError } from 'axios';
import { HTTP_CONFIG } from '../../http/http.config.js';

/** Recognize Axios failures with a configured transient status or transport code. */
export function isRetryableError(error: unknown): boolean {
  if (!isAxiosError(error)) {
    return false;
  }

  const status = error.response?.status;

  if (status !== undefined) {
    return HTTP_CONFIG.retry.retryableStatuses.some(
      (retryableStatus) => retryableStatus === status,
    );
  }

  return HTTP_CONFIG.retry.retryableErrorCodes.some(
    (code) => code === error.code,
  );
}

/**
 * Convert seconds or an HTTP date to nonnegative milliseconds. Ignore invalid
 * values.
 */
export function parseRetryAfter(
  value: unknown,
  now = Date.now(),
): number | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return undefined;
  }

  const normalized = String(value).trim();

  if (!normalized) {
    return undefined;
  }

  // Retry-After: 10
  if (/^\d+$/.test(normalized)) {
    return Number(normalized) * 1000;
  }

  // Retry-After: Fri, 04 Dec 2026 15:30:00 GMT
  const timestamp = Date.parse(normalized);

  if (Number.isNaN(timestamp)) {
    return undefined;
  }

  return Math.max(0, timestamp - now);
}

/** Add jitter to exponential backoff and cap the result at the configured maximum. */
export function calculateRetryDelay(retryNumber: number): number {
  const { baseDelayMs, maxDelayMs, jitterMs } = HTTP_CONFIG.retry;

  const exponentialDelay = baseDelayMs * 2 ** (retryNumber - 1);

  const jitter = Math.random() * jitterMs;

  return Math.min(exponentialDelay + jitter, maxDelayMs);
}
