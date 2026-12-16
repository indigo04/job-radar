import { describe, expect, it } from 'vitest';
import { AppModule } from './app.module.js';
import { ignoreRequest, observeRuntime } from './observe.js';

const enabled = {
  OBSERVE_ENABLED: 'true',
  OBSERVE_APP_KEY: 'test-key',
  OBSERVE_APP_SECRET: 'test-secret',
};

describe('Observe runtime', () => {
  it.each([
    {},
    { ...enabled, OBSERVE_ENABLED: 'false' },
    { ...enabled, OBSERVE_ENABLED: 'yes' },
    { ...enabled, NODE_ENV: 'test' },
  ])(
    'leaves the original module uninstrumented by default and in tests',
    (env) => {
      expect(observeRuntime(env)).toEqual({
        root: AppModule,
        instrument: undefined,
      });
    },
  );

  it.each([
    { OBSERVE_APP_KEY: undefined },
    { OBSERVE_APP_SECRET: '  ' },
    { OBSERVE_APP_KEY: 'YOUR_APP_KEY' },
    { OBSERVE_APP_SECRET: 'YOUR_APP_SECRET' },
  ])(
    'rejects incomplete or placeholder credentials without echoing them',
    (overrides) => {
      expect(() => observeRuntime({ ...enabled, ...overrides })).toThrow(
        /^Observe requires OBSERVE_APP_KEY and OBSERVE_APP_SECRET$/,
      );
    },
  );

  it('loads the HTTP instrument only on explicit opt-in', () => {
    const runtime = observeRuntime(enabled);
    expect(runtime.root).not.toBe(AppModule);
    expect(runtime.instrument).toBeDefined();
  });

  it('ignores the Compose poll without hiding ordinary source reads', () => {
    const headers = { 'user-agent': 'JobRadar-Health' };
    expect(ignoreRequest({ url: '/api/v1/internal/sources', headers })).toBe(
      true,
    );
    expect(ignoreRequest({ url: '/api/v1/jobs', headers })).toBe(false);
  });

  it.each([
    ['/', false],
    ['/jobs?q=private', false],
    ['/jobs/12345678-1234-4123-8123-123456789abc', false],
    ['/internal/sources', false],
    ['/internal/scrape-runs/acquire', false],
    [
      '/internal/scrape-runs/12345678-1234-4123-8123-123456789abc/complete',
      false,
    ],
    ['/auth/google/callback?code=secret', true],
    ['/auth/me', true],
    ['/profile', true],
    ['/jobs/private', true],
    ['/jobs-other', true],
  ] as const)('applies the route policy to %s', (path, ignored) => {
    expect(ignoreRequest({ url: '/api/v1' + path, headers: {} })).toBe(ignored);
  });
});
