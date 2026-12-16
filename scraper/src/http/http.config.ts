/**
 * External request timeout, redirect limit, retryable failures and bounded backoff
 * settings.
 */
export const HTTP_CONFIG = {
  timeoutMs: 15_000,
  maxRedirects: 5,

  retry: {
    maxRetries: 3,
    baseDelayMs: 2_000,
    maxDelayMs: 30_000,
    jitterMs: 500,

    retryableStatuses: [408, 429, 500, 502, 503, 504],

    retryableErrorCodes: [
      'ECONNABORTED',
      'ECONNRESET',
      'ETIMEDOUT',
      'ECONNREFUSED',
      'EAI_AGAIN',
      'ERR_NETWORK',
    ],
  },
} as const;
