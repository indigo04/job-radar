/** Optional environment strings read before backend client initialization. */
export interface BackendApiConfigInput {
  readonly apiUrl?: string;
  readonly apiKey?: string;
  readonly timeoutMs?: string;
  readonly completionTimeoutMs?: string;
}

/** Canonical API root, internal credential and per-operation timeout budgets. */
export interface BackendApiConfig {
  readonly baseUrl: string;
  readonly apiKey: string;
  readonly timeoutMs: number;
  readonly completionTimeoutMs: number;
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Require the versioned API root and HTTPS outside loopback. Reject embedded
 * credentials and URL suffixes.
 */
function parseApiUrl(input: string | undefined): string {
  const value = input?.trim();

  if (!value) {
    throw new Error('API_URL is required');
  }

  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new Error('API_URL must be a valid URL');
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('API_URL must use HTTP or HTTPS');
  }

  if (url.protocol === 'http:' && !LOOPBACK_HOSTS.has(url.hostname)) {
    throw new Error('API_URL must use HTTPS outside localhost');
  }

  if (url.username || url.password || url.search || url.hash) {
    throw new Error(
      'API_URL must not contain credentials, query parameters or fragments',
    );
  }

  if (url.pathname !== '/api/v1' && url.pathname !== '/api/v1/') {
    throw new Error('API_URL must end with /api/v1');
  }

  return `${url.origin}/api/v1`;
}

/** Require a lowercase 256-bit hexadecimal API credential. */
function parseApiKey(input: string | undefined): string {
  if (
    typeof input !== 'string' ||
    input.length !== 64 ||
    !/^[a-f0-9]{64}$/u.test(input)
  ) {
    throw new Error(
      'INTERNAL_API_KEY must be a lowercase 64-character hexadecimal string',
    );
  }

  return input;
}

/** Apply the configured millisecond default and enforce a bounded decimal integer. */
function parseTimeout(
  input: string | undefined,
  name: string,
  defaultValue: number,
  min: number,
  max: number,
): number {
  const value = (input ?? String(defaultValue)).trim();

  if (!/^\d+$/u.test(value)) {
    throw new Error(`${name} must be an integer`);
  }

  const timeout = Number(value);

  if (!Number.isSafeInteger(timeout) || timeout < min || timeout > max) {
    throw new Error(`${name} must be between ${min} and ${max}`);
  }

  return timeout;
}

/** Validate and freeze connection settings for the internal API. */
export function parseBackendApiConfig(
  input: BackendApiConfigInput,
): BackendApiConfig {
  const baseUrl = parseApiUrl(input.apiUrl);

  const apiKey = parseApiKey(input.apiKey);

  const timeoutMs = parseTimeout(
    input.timeoutMs,
    'SCRAPER_API_TIMEOUT_MS',
    15_000,
    1_000,
    60_000,
  );

  const completionTimeoutMs = parseTimeout(
    input.completionTimeoutMs,
    'SCRAPER_API_COMPLETION_TIMEOUT_MS',
    90_000,
    60_000,
    180_000,
  );

  return Object.freeze({
    baseUrl,
    apiKey,
    timeoutMs,
    completionTimeoutMs,
  });
}
