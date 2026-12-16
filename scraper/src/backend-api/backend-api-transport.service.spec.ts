import { inspect } from 'node:util';
import axios, { AxiosError } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { JobSource } from '../common/enums/job.enums.js';
import { BackendApiError } from './backend-api.errors.js';
import { BACKEND_API_LIMITS } from './backend-api.limits.js';
import { normalizedJobSchema } from '../common/schemas/normalized-job.schema.js';
import {
  completeScrapeRunSchema,
  sourcesResponseSchema,
} from './backend-api.schemas.js';
import {
  BackendApiTransportService,
  type BackendApiRequest,
} from './backend-api-transport.service.js';

const runId = '550e8400-e29b-41d4-a716-446655440000';
const requestId = '550e8400-e29b-41d4-a716-446655440001';
const leaseToken = 'b'.repeat(64);
const config = {
  baseUrl: 'https://example.org/api/v1',
  apiKey: 'a'.repeat(64),
  timeoutMs: 12_000,
  completionTimeoutMs: 110_000,
};
const sources = { operation: 'sources' } as const;
const acquire = {
  operation: 'acquire',
  body: { leaseToken, requestId, source: JobSource.DOU, trigger: 'LOCAL' },
} as const;
const heartbeat = {
  operation: 'heartbeat',
  runId,
  body: { leaseToken },
} as const;
const complete = {
  operation: 'complete',
  runId,
  body: {
    leaseToken,
    result: {
      source: JobSource.DOU,
      status: 'SUCCESS',
      startedAt: '2026-12-09T00:00:00Z',
      finishedAt: '2026-12-09T00:00:01Z',
      durationMs: 1000,
      counts: { fetched: 0, normalized: 0, rejected: 0, duplicates: 0 },
      jobs: [],
      issues: [],
    },
  },
} as const;
const response = {
  status: 200,
  headers: { 'content-type': 'application/json; charset=utf-8' },
  data: '{"sources":[]}',
};

/** Replace only the network boundary, so the service still constructs its own request. */
function setup() {
  const http = axios.create();
  const send = vi.spyOn(http, 'request').mockResolvedValue(response);
  const create = vi.spyOn(axios, 'create').mockReturnValue(http);
  const getConfig = vi.fn(() => config);
  const transport = new BackendApiTransportService({ getConfig });
  return { transport, send, create, getConfig };
}

afterEach(() => vi.restoreAllMocks());

describe('Internal API transport', () => {
  it('keeps credentials out of shared Axios defaults and reads configuration on demand', async () => {
    const { transport, create, getConfig, send } = setup();
    expect(getConfig).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        proxy: false,
        maxRedirects: 0,
        maxBodyLength: BACKEND_API_LIMITS.bodyBytes,
        maxContentLength: BACKEND_API_LIMITS.bodyBytes,
        validateStatus: null,
      }),
    );
    expect(inspect(create.mock.calls)).not.toContain(config.apiKey);
    await expect(
      transport.request(sources, sourcesResponseSchema),
    ).resolves.toEqual({ sources: [] });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        url: config.baseUrl + '/internal/sources',
        method: 'GET',
        timeout: config.timeoutMs,
        data: undefined,
        headers: {
          Authorization: 'Bearer ' + config.apiKey,
          Accept: 'application/json',
        },
        signal: expect.any(AbortSignal),
      }),
    );
    expect(axios.defaults.headers.common.Authorization).toBeUndefined();
  });

  it.each([
    [acquire, 'acquire', config.timeoutMs],
    [heartbeat, runId + '/heartbeat', config.timeoutMs],
    [complete, runId + '/complete', config.completionTimeoutMs],
  ] as const)(
    'sends a single JSON POST to %s',
    async (input, path, timeout) => {
      const { transport, send } = setup();
      send.mockResolvedValue({ ...response, data: '{"ok":true}' });
      await expect(
        transport.request(input, z.object({ ok: z.literal(true) })),
      ).resolves.toEqual({ ok: true });
      expect(send).toHaveBeenCalledOnce();
      expect(send).toHaveBeenCalledWith(
        expect.objectContaining({
          url: config.baseUrl + '/internal/scrape-runs/' + path,
          method: 'POST',
          timeout,
          data: JSON.stringify(input.body),
          headers: {
            Authorization: 'Bearer ' + config.apiKey,
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
        }),
      );
    },
  );

  it('rejects missing configuration before opening a connection', async () => {
    const { transport, send, getConfig } = setup();
    getConfig.mockImplementation(() => {
      throw new Error(config.apiKey);
    });
    await expect(
      transport.request(sources, sourcesResponseSchema),
    ).rejects.toMatchObject({ failure: { kind: 'CONFIGURATION' } });
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    { ...heartbeat, runId: '../sources' },
    { ...complete, runId: runId + '?redirect=1' },
    { operation: 'https://other.invalid/' },
    { ...heartbeat, body: { toJSON: () => undefined } },
    { ...heartbeat, body: { value: 1n } },
  ])(
    'blocks unsafe routes and non-serializable bodies before I/O (%#)',
    async (input) => {
      const { transport, send } = setup();
      await expect(
        transport.request(input as BackendApiRequest, z.unknown()),
      ).rejects.toMatchObject({ failure: { kind: 'INVALID_REQUEST' } });
      expect(send).not.toHaveBeenCalled();
    },
  );

  it('counts escaped JSON and UTF-8 bytes in the entire request at the 5 MiB boundary', async () => {
    const { transport, send } = setup();
    // Spread the payload over valid vacancies so each individual field fits.
    const jobs = Array.from({ length: 53 }, (_, index) =>
      normalizedJobSchema.parse({
        externalId: String(index),
        source: JobSource.DOU,
        title: 'Dev',
        company: 'Company',
        url: 'https://example.org/jobs/' + index,
        description: index === 0 ? 'ї"' : 'x'.repeat(100_000),
      }),
    );
    const body = {
      leaseToken,
      result: {
        ...complete.body.result,
        jobs,
        counts: {
          ...complete.body.result.counts,
          normalized: jobs.length,
          fetched: jobs.length,
        },
      },
    };
    const remaining =
      BACKEND_API_LIMITS.bodyBytes - Buffer.byteLength(JSON.stringify(body));
    jobs[0].description += 'x'.repeat(remaining);
    expect(completeScrapeRunSchema.safeParse(body).success).toBe(true);
    const input = { ...complete, body };
    await transport.request(input, sourcesResponseSchema);
    const json = JSON.stringify(body);
    expect(send.mock.calls[0][0].data).toBe(json);
    expect(Buffer.byteLength(json)).toBe(BACKEND_API_LIMITS.bodyBytes);
    jobs[0].description += 'x';
    expect(JSON.stringify(body).length).toBe(BACKEND_API_LIMITS.bodyBytes);
    await expect(
      transport.request(input, sourcesResponseSchema),
    ).rejects.toMatchObject({ failure: { kind: 'PAYLOAD_TOO_LARGE' } });
    expect(send).toHaveBeenCalledOnce();
  });

  it.each([
    [401, '<html>unauthorized</html>', undefined],
    [409, '{"code":"LEASE_EXPIRED"}', 'LEASE_EXPIRED'],
    [400, '{"code":"VALIDATION_FAILED","issues":[]}', 'VALIDATION_FAILED'],
    [503, '{"code":"DATABASE_CLOCK_CONFLICT"}', 'DATABASE_CLOCK_CONFLICT'],
    [
      429,
      JSON.stringify({ code: config.apiKey, message: leaseToken }),
      undefined,
    ],
    [502, 'null', undefined],
    [201, response.data, undefined],
  ] as const)(
    'retains only a known domain code for HTTP %i',
    async (status, data, code) => {
      const { transport, send } = setup();
      send.mockResolvedValue({ ...response, status, data });
      const error = await transport
        .request(sources, sourcesResponseSchema)
        .catch((failure: unknown) => failure);
      expect(error).toBeInstanceOf(BackendApiError);
      expect(error).toMatchObject({ failure: { kind: 'HTTP', status, code } });
      expect(inspect(error)).not.toContain(config.apiKey);
      expect(inspect(error)).not.toContain(leaseToken);
      expect(send).toHaveBeenCalledOnce();
    },
  );

  it.each([
    { data: '{"sources":' },
    { data: JSON.stringify({ sources: [], secret: leaseToken }) },
    { headers: {} },
    { headers: { 'content-type': 'text/html' } },
  ])(
    'rejects malformed or out-of-contract success responses (%#)',
    async (patch) => {
      const { transport, send } = setup();
      send.mockResolvedValue({ ...response, ...patch });
      const error = await transport
        .request(sources, sourcesResponseSchema)
        .catch((failure: unknown) => failure);
      expect(error).toMatchObject({ failure: { kind: 'INVALID_RESPONSE' } });
      expect(inspect(error)).not.toContain(leaseToken);
    },
  );

  it.each([
    [new AxiosError(config.apiKey, 'ECONNABORTED'), 'TIMEOUT'],
    [new AxiosError(config.apiKey, 'ETIMEDOUT'), 'TIMEOUT'],
    [new AxiosError(config.apiKey, 'ERR_BAD_RESPONSE'), 'INVALID_RESPONSE'],
    [new AxiosError(config.apiKey, 'ECONNRESET'), 'NETWORK'],
    [new Error(config.apiKey), 'NETWORK'],
  ] as const)(
    'sanitizes transport failure %# without replay',
    async (cause, kind) => {
      const { transport, send } = setup();
      send.mockRejectedValue(cause);
      const error = await transport
        .request(complete, z.unknown())
        .catch((failure: unknown) => failure);
      expect(error).toBeInstanceOf(BackendApiError);
      expect(error).toMatchObject({ failure: { kind } });
      expect(inspect(error)).not.toContain(config.apiKey);
      expect(send).toHaveBeenCalledOnce();
    },
  );

  it('recognizes an expired overall deadline even when Axios reports cancellation', async () => {
    const { transport, send } = setup();
    const deadline = vi
      .spyOn(AbortSignal, 'timeout')
      .mockReturnValue(AbortSignal.abort());
    send.mockRejectedValue(new AxiosError('canceled', 'ERR_CANCELED'));
    await expect(
      transport.request(complete, z.unknown()),
    ).rejects.toMatchObject({ failure: { kind: 'TIMEOUT' } });
    expect(deadline).toHaveBeenCalledWith(config.completionTimeoutMs);
    expect(send).toHaveBeenCalledOnce();
  });
});
