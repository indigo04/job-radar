import type { ConfigService } from '@nestjs/config';

import { describe, expect, it, vi } from 'vitest';

import { BackendApiConfigService } from './backend-api-config.service.js';

describe('BackendApiConfigService', () => {
  it('defers configuration validation until first access', () => {
    const get = vi.fn((_name: string) => undefined);

    const configService = {
      get,
    } as unknown as ConfigService;

    const service = new BackendApiConfigService(configService);

    expect(get).not.toHaveBeenCalled();

    expect(() => service.getConfig()).toThrow(/API_URL/);
  });

  it('caches the first valid configuration', () => {
    const values: Record<string, string> = {
      API_URL: 'http://localhost:4000/api/v1',

      INTERNAL_API_KEY: 'a'.repeat(64),

      SCRAPER_API_TIMEOUT_MS: '20000',

      SCRAPER_API_COMPLETION_TIMEOUT_MS: '120000',
    };

    const get = vi.fn((name: string) => values[name]);

    const configService = {
      get,
    } as unknown as ConfigService;

    const service = new BackendApiConfigService(configService);

    const first = service.getConfig();

    expect(first).toEqual({
      baseUrl: 'http://localhost:4000/api/v1',

      apiKey: 'a'.repeat(64),

      timeoutMs: 20_000,

      completionTimeoutMs: 120_000,
    });

    const second = service.getConfig();

    expect(second).toBe(first);

    expect(get).toHaveBeenCalledTimes(4);
  });
});
