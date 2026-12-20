import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import timer from './index.js';

const send = vi.fn<typeof fetch>();
function request(name = 'jobradar-backup', id = 'tick', type = 'schedule') {
  return new Request('https://timer.example/refresh', {
    method: 'POST',
    headers: { 'x-neon-trigger-invocation-id': id },
    body: JSON.stringify({
      version: 1,
      invocation_id: 'tick',
      trigger: { type, id: 'trigger-1', name },
      data: {
        scheduled_at: '2026-12-20T17:26:00Z',
        bucket_name: 'bucket',
        object_key: 'object',
      },
    }),
  });
}
describe('Neon backup timer', () => {
  beforeEach(() => {
    vi.stubEnv('JOBRADAR_DISPATCH_TOKEN', 'mock-token');
    vi.stubGlobal('fetch', send);
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    send.mockReset();
  });
  it.each([
    [new Request('https://timer.example/refresh'), 404],
    [new Request('https://timer.example/other', { method: 'POST' }), 404],
    [new Request('https://timer.example/refresh', { method: 'POST' }), 403],
    [request('wrong'), 403],
    [request('jobradar-backup', 'other'), 403],
    [request('jobradar-backup', 'tick', 'storage_object_created'), 403],
  ] as const)(
    'rejects an untrusted caller or incorrect trigger %#',
    async (req, code) => {
      expect((await timer.fetch(req)).status).toBe(code);
      expect(send).not.toHaveBeenCalled();
    },
  );
  it('fails closed when the dedicated token is missing', async () => {
    vi.stubEnv('JOBRADAR_DISPATCH_TOKEN', undefined);
    expect((await timer.fetch(request())).status).toBe(503);
    expect(send).not.toHaveBeenCalled();
  });
  it.each([
    [204, 204],
    [200, 204],
    [401, 502],
    [429, 502],
  ])(
    'handles GitHub HTTP %i without passing through the response',
    async (status, expected) => {
      send.mockResolvedValue(new Response(null, { status }));
      const response = await timer.fetch(request());
      expect(response.status).toBe(expected);
      expect(await response.text()).toBe('');
      expect(send).toHaveBeenCalledExactlyOnceWith(
        'https://api.github.com/repos/indigo04/job-radar/actions/workflows/scraper-fallback.yml/dispatches',
        expect.objectContaining({
          method: 'POST',
          redirect: 'error',
          headers: expect.objectContaining({
            Authorization: 'Bearer mock-token',
          }),
          body: JSON.stringify({ ref: 'main' }),
          signal: expect.any(AbortSignal),
        }),
      );
      expect(console.log).toHaveBeenCalledExactlyOnceWith(
        'JobRadar workflow dispatch HTTP',
        status,
      );
    },
  );
  it('does not replay an ambiguous network failure or log its details', async () => {
    send.mockRejectedValue(new Error('sensitive'));
    const response = await timer.fetch(request());
    expect(response.status).toBe(502);
    expect(await response.text()).toBe('');
    expect(send).toHaveBeenCalledOnce();
    expect(console.log).not.toHaveBeenCalled();
  });
});
