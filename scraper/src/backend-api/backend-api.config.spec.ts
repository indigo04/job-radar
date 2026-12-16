import { describe, expect, it } from 'vitest';

import { parseBackendApiConfig } from './backend-api.config.js';

const validInput = {
  apiUrl: 'http://localhost:4000/api/v1',
  apiKey: 'a'.repeat(64),
};

describe('parseBackendApiConfig', () => {
  it('uses default timeout values', () => {
    const config = parseBackendApiConfig(validInput);

    expect(config).toEqual({
      baseUrl: 'http://localhost:4000/api/v1',

      apiKey: validInput.apiKey,

      timeoutMs: 15_000,
      completionTimeoutMs: 90_000,
    });
  });

  it('accepts custom timeout values', () => {
    const config = parseBackendApiConfig({
      ...validInput,

      timeoutMs: '20000',
      completionTimeoutMs: '120000',
    });

    expect(config.timeoutMs).toBe(20_000);

    expect(config.completionTimeoutMs).toBe(120_000);
  });

  it.each([
    ['http://127.0.0.1:4000/api/v1/', 'http://127.0.0.1:4000/api/v1'],
    [
      'https://example-production.up.railway.app/api/v1/',
      'https://example-production.up.railway.app/api/v1',
    ],
    ['http://[::1]:4000/api/v1', 'http://[::1]:4000/api/v1'],
  ])('normalizes API URL %s', (apiUrl, expected) => {
    const config = parseBackendApiConfig({
      ...validInput,
      apiUrl,
    });

    expect(config.baseUrl).toBe(expected);
  });

  it.each([
    undefined,
    '',
    'invalid-url',
    'ftp://localhost/api/v1',
    'http://example.com/api/v1',
    'http://localhost:4000/api/v2',
    'https://user:password@example.com/api/v1',
    'https://example.com/api/v1?key=value',
    'https://example.com/api/v1#fragment',
  ])('rejects invalid API URL %#', (apiUrl) => {
    expect(() =>
      parseBackendApiConfig({
        ...validInput,
        apiUrl,
      }),
    ).toThrow(/API_URL/);
  });

  it.each([undefined, '', 'A'.repeat(64), 'a'.repeat(63), 'g'.repeat(64)])(
    'rejects invalid API key %#',
    (apiKey) => {
      expect(() =>
        parseBackendApiConfig({
          ...validInput,
          apiKey,
        }),
      ).toThrow(/INTERNAL_API_KEY/);
    },
  );

  it.each(['0', '999', '60001', '1.5', 'abc'])(
    'rejects invalid request timeout %s',
    (timeoutMs) => {
      expect(() =>
        parseBackendApiConfig({
          ...validInput,
          timeoutMs,
        }),
      ).toThrow(/SCRAPER_API_TIMEOUT_MS/);
    },
  );

  it.each(['59999', '180001', '-1', '1e5', ''])(
    'rejects invalid completion timeout %s',
    (completionTimeoutMs) => {
      expect(() =>
        parseBackendApiConfig({
          ...validInput,
          completionTimeoutMs,
        }),
      ).toThrow(/SCRAPER_API_COMPLETION_TIMEOUT_MS/);
    },
  );

  it('returns immutable configuration', () => {
    const config = parseBackendApiConfig(validInput);

    expect(Object.isFrozen(config)).toBe(true);
  });
});
