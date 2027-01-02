import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import watchdog from './watchdog.js';

const send = vi.fn<typeof fetch>();
const api = 'https://test-app.up.railway.app/api/v1';

/** Model the managed trigger envelope with an unrelated, untrusted URL in the request. */
function tick(name = 'jobradar-watchdog', type = 'schedule') {
  return new Request('https://timer.example/wake?url=https://other.example', {
    method: 'POST',
    headers: {
      'x-neon-trigger-invocation-id': 'tick',
      Authorization: 'private',
    },
    body: JSON.stringify({
      version: 1,
      invocation_id: 'tick',
      trigger: { type, id: 'trigger-1', name },
      data: {
        scheduled_at: '2027-01-01T10:00:00Z',
        bucket_name: 'bucket',
        object_key: 'key',
      },
    }),
  });
}

describe('independent Neon watchdog timer', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', send);
    vi.stubEnv('JOBRADAR_PUBLIC_API_URL', api);
    vi.stubEnv('JOBRADAR_PUBLIC_WEB_URL', undefined);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    send.mockReset();
  });
  it.each([
    [new Request('https://timer.example/wake'), 404],
    [new Request('https://timer.example/refresh', { method: 'POST' }), 404],
    [new Request('https://timer.example/wake', { method: 'POST' }), 403],
    [tick('jobradar-backup'), 403],
    [tick('jobradar-watchdog', 'storage_object_created'), 403],
  ] as const)(
    'rejects unrelated or unauthenticated deliveries %#',
    async (request, status) => {
      expect((await watchdog.fetch(request)).status).toBe(status);
      expect(send).not.toHaveBeenCalled();
    },
  );
  it.each([
    undefined,
    api + '/internal/sources',
    api + '?secret=1',
    'https://example.org/api/v1',
    'http://test-app.up.railway.app/api/v1',
  ])('rejects missing or unsafe destinations %#', async (url) => {
    vi.stubEnv('JOBRADAR_PUBLIC_API_URL', url);
    expect((await watchdog.fetch(tick())).status).toBe(503);
    expect(send).not.toHaveBeenCalled();
  });
  it.each([
    [200, 204],
    [302, 502],
    [503, 502],
  ])(
    'checks the public API with no credentials on HTTP %i',
    async (http, status) => {
      send.mockResolvedValue(new Response('private', { status: http }));
      const response = await watchdog.fetch(tick());
      expect(response.status).toBe(status);
      expect(await response.text()).toBe('');
      expect(send).toHaveBeenCalledExactlyOnceWith(api, {
        method: 'GET',
        cache: 'no-store',
        redirect: 'error',
        signal: expect.any(AbortSignal),
      });
      expect(console.log).toHaveBeenCalledExactlyOnceWith(
        'JobRadar watchdog API HTTP',
        http,
        http === 200 ? 'pass' : 'fail',
        expect.any(Number),
      );
    },
  );
  it('surfaces a failed wake without exposing the underlying error', async () => {
    send.mockRejectedValue(Error('private'));
    expect((await watchdog.fetch(tick())).status).toBe(502);
    expect(console.warn).toHaveBeenCalledExactlyOnceWith(
      'JobRadar watchdog API unreachable',
    );
    expect(send).toHaveBeenCalledOnce();
  });

  it.each([
    [401, 'Sign in with Google', 204],
    [200, 'Sign in with Google', 502],
    [401, 'unrelated page', 502],
  ] as const)(
    'checks the owner guard and dashboard %#',
    async (guard, html, status) => {
      const web = 'https://test-app.vercel.app';
      vi.stubEnv('JOBRADAR_PUBLIC_WEB_URL', web);
      send
        .mockResolvedValueOnce(new Response('ok'))
        .mockResolvedValueOnce(new Response(null, { status: guard }))
        .mockResolvedValueOnce(new Response(html));
      expect((await watchdog.fetch(tick())).status).toBe(status);
      expect(send.mock.calls.map(([url]) => url)).toEqual([
        api,
        api + '/auth/me',
        web + '/account',
      ]);
      expect(JSON.stringify(vi.mocked(console.log).mock.calls)).not.toContain(
        html,
      );
    },
  );
  it('rejects a dashboard path override before calling any service', async () => {
    vi.stubEnv('JOBRADAR_PUBLIC_WEB_URL', 'https://test.vercel.app/redirect');
    expect((await watchdog.fetch(tick())).status).toBe(503);
    expect(send).not.toHaveBeenCalled();
  });
});
