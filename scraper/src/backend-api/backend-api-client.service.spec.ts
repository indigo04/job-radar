import { inspect } from 'node:util';
import axios from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as timers from '../common/utils/delay.js';

import { JobSource } from '../common/enums/job.enums.js';
import { normalizedJobSchema } from '../common/schemas/normalized-job.schema.js';
import type { CompleteScrapeRunInput } from '../types/backend-api.types.js';
import { BackendApiClientService } from './backend-api-client.service.js';
import { BackendApiTransportService } from './backend-api-transport.service.js';
import { BackendApiError } from './backend-api.errors.js';

const runId = '550e8400-e29b-41d4-a716-446655440000';
const requestId = '550e8400-e29b-41d4-a716-446655440001';
const otherId = '550e8400-e29b-41d4-a716-446655440002';
const leaseToken = 'b'.repeat(64);
const source = JobSource.DOU;
const acquire = { source, requestId, leaseToken, trigger: 'LOCAL' } as const;
const heartbeat = { leaseToken };
const renewal = {
  runId,
  leaseExpiresAt: '2026-12-10T10:05:00Z',
  heartbeatIntervalSeconds: 60,
};
const lease = {
  ...renewal,
  source,
  requestId,
  startedAt: '2026-12-10T10:00:00Z',
  replayed: false,
};
const job = normalizedJobSchema.parse({
  source,
  externalId: '1',
  title: 'Developer',
  company: 'Acme',
  description: 'Розробка',
  url: 'https://example.org/1',
});
const complete = {
  leaseToken,
  result: {
    source,
    status: 'SUCCESS',
    startedAt: '2026-12-10T10:00:01Z',
    finishedAt: '2026-12-10T10:00:02Z',
    durationMs: 1000,
    counts: { fetched: 2, normalized: 1, rejected: 0, duplicates: 1 },
    jobs: [job],
    issues: [],
  },
} satisfies CompleteScrapeRunInput;
const receipt = {
  runId,
  requestId,
  source,
  status: 'SUCCESS',
  startedAt: lease.startedAt,
  finishedAt: '2026-12-10T10:00:03Z',
  durationMs: 1000,
  counts: complete.result.counts,
  persistence: { jobsFound: 1, jobsCreated: 1, jobsUpdated: 0, jobsSkipped: 0 },
  replayed: false,
};

/** Stub only the network so the real transport applies the client's response schema. */
function setup() {
  const http = axios.create();
  const send = vi.spyOn(http, 'request');
  vi.spyOn(axios, 'create').mockReturnValue(http);
  const transport = new BackendApiTransportService({
    getConfig: () => ({
      baseUrl: 'https://example.org/api/v1',
      apiKey: 'a'.repeat(64),
      timeoutMs: 15_000,
      completionTimeoutMs: 90_000,
    }),
  });
  const client = new BackendApiClientService(transport);
  function reply(data: unknown, status = 200) {
    send.mockResolvedValueOnce({
      status,
      headers: { 'content-type': 'application/json' },
      data: JSON.stringify(data),
    });
  }
  return { client, send, reply };
}

afterEach(() => vi.restoreAllMocks());

describe('BackendApiClientService', () => {
  it('validates publication checks on both sides of the internal transport', async () => {
    const { client, send, reply } = setup();
    const target = {
      id: runId,
      title: job.title,
      url: job.url,
      externalId: job.externalId,
      lastSeenAt: lease.startedAt,
      statusCheckedAt: null,
    };
    reply({ targets: [target] });
    expect(await client.duePublications(source)).toEqual({ targets: [target] });
    const report = {
      source: 'DOU' as const,
      checks: [{ ...target, result: 'UNKNOWN' as const }],
    };
    reply({ applied: 1 });
    expect(await client.reportPublications(report)).toEqual({ applied: 1 });
    expect(
      send.mock.calls.map(([r]) => [
        r.method,
        r.url,
        JSON.parse(String(r.data)) as unknown,
      ]),
    ).toEqual([
      [
        'POST',
        'https://example.org/api/v1/internal/publications/due',
        { source },
      ],
      [
        'POST',
        'https://example.org/api/v1/internal/publications/report',
        report,
      ],
    ]);
    expect(() => client.reportPublications({ source, checks: [] })).toThrow(
      BackendApiError,
    );
    reply({ targets: [{ ...target, lastSeenAt: null }] });
    await expect(client.duePublications(source)).rejects.toThrow(
      BackendApiError,
    );
  });
  it('returns disabled sources and nullable timestamps without local filtering', async () => {
    const { client, send, reply } = setup();
    const registry = {
      sources: [
        {
          name: source,
          baseUrl: 'https://jobs.dou.ua',
          isEnabled: false,
          lastAttemptAt: null,
          lastSuccessAt: null,
        },
      ],
    };
    reply(registry);
    await expect(client.getSources()).resolves.toEqual(registry);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'GET',
        url: 'https://example.org/api/v1/internal/sources',
      }),
    );
  });

  it.each([false, true])(
    'preserves the caller credentials for acquisition with replayed=%s',
    async (replayed) => {
      const { client, reply, send } = setup();
      const input = Object.freeze({
        ...acquire,
        requestId: requestId.toUpperCase(),
      });
      reply({ ...lease, replayed });
      await expect(client.acquire(input)).resolves.toEqual({
        ...lease,
        replayed,
      });
      expect(JSON.parse(String(send.mock.calls[0][0].data))).toEqual(input);
      expect(send).toHaveBeenCalledOnce();
    },
  );

  it('keeps concurrent renewals independent when replies arrive out of order', async () => {
    const { client, send, reply } = setup();
    let resolveFirst!: (value: unknown) => void;
    send.mockReturnValueOnce(
      new Promise<unknown>((resolve) => {
        resolveFirst = resolve;
      }),
    );
    reply({ ...renewal, runId: otherId });
    const first = client.heartbeat(runId, heartbeat);
    await expect(
      client.heartbeat(otherId, { leaseToken: 'c'.repeat(64) }),
    ).resolves.toEqual({ ...renewal, runId: otherId });
    resolveFirst({
      status: 200,
      headers: { 'content-type': 'application/json' },
      data: JSON.stringify(renewal),
    });
    await expect(first).resolves.toEqual(renewal);
    expect(send.mock.calls.map(([config]) => config.data)).toEqual([
      JSON.stringify(heartbeat),
      JSON.stringify({ leaseToken: 'c'.repeat(64) }),
    ]);
  });

  it('uses the submitted snapshot even if the caller later mutates its result', async () => {
    const { client, send, reply } = setup();
    const input = structuredClone(complete);
    reply({ ...receipt, replayed: true });
    const result = client.complete(runId, input);
    input.result.counts.fetched = 9;
    input.result.jobs[0].title = 'Changed';
    await expect(result).resolves.toEqual({ ...receipt, replayed: true });
    expect(JSON.parse(String(send.mock.calls[0][0].data))).toEqual(complete);
    expect(send).toHaveBeenCalledOnce();
  });

  it('accepts partial collection with a persisted job and a rejected record', async () => {
    const { client, reply } = setup();
    const counts = { fetched: 2, normalized: 1, rejected: 1, duplicates: 0 };
    const input = {
      leaseToken,
      result: {
        ...complete.result,
        status: 'PARTIAL',
        counts,
        issues: [
          {
            stage: 'NORMALIZE',
            code: 'NORMALIZATION_FAILED',
            message: 'invalid',
            rawIndex: 1,
          },
        ],
      },
    } satisfies CompleteScrapeRunInput;
    const expected = { ...receipt, status: 'PARTIAL', counts };
    reply(expected);
    await expect(client.complete(runId, input)).resolves.toEqual(expected);
  });

  it('returns a recorded fetch failure as a valid terminal outcome', async () => {
    const { client, reply } = setup();
    const counts = { fetched: null, normalized: 0, rejected: 0, duplicates: 0 };
    const input = {
      leaseToken,
      result: {
        ...complete.result,
        status: 'FAILED',
        counts,
        jobs: [],
        issues: [{ stage: 'FETCH', code: 'FETCH_FAILED', message: 'offline' }],
      },
    } satisfies CompleteScrapeRunInput;
    const expected = {
      ...receipt,
      status: 'FAILED',
      counts,
      persistence: { ...receipt.persistence, jobsFound: 0, jobsCreated: 0 },
    };
    reply(expected);
    await expect(client.complete(runId, input)).resolves.toEqual(expected);
  });

  it('rejects invalid identities, credentials, local skips and inconsistent counts before transport', async () => {
    const { client, send } = setup();
    const invalid = [
      client.acquire({ ...acquire, requestId: 'bad' }),
      client.acquire({ ...acquire, leaseToken: 'bad' }),
      client.heartbeat('../acquire', heartbeat),
      client.heartbeat(runId, { leaseToken: 'bad' }),
      client.complete('invalid', complete),
      client.complete(runId, {
        ...complete,
        result: { ...complete.result, jobs: [] },
      }),
      // Simulate a JavaScript caller bypassing the compile-time exclusion of SKIPPED.
      client.complete(runId, {
        ...complete,
        result: { ...complete.result, status: 'SKIPPED' },
      } as unknown as CompleteScrapeRunInput),
    ];
    const results = await Promise.allSettled(invalid);
    for (const result of results) {
      expect(result).toMatchObject({
        status: 'rejected',
        reason: {
          name: 'BackendApiError',
          failure: { kind: 'INVALID_REQUEST' },
        },
      });
      expect(inspect(result)).not.toContain(leaseToken);
    }
    expect(send).not.toHaveBeenCalled();
  });

  it.each([{ source: JobSource.DJINNI }, { requestId: otherId }])(
    'rejects a different acquisition identity %o',
    async (patch) => {
      const { client, reply } = setup();
      reply({ ...lease, ...patch, replayed: true });
      await expect(client.acquire(acquire)).rejects.toMatchObject({
        failure: { kind: 'INVALID_RESPONSE' },
      });
    },
  );

  it('rejects a renewal for another run', async () => {
    const { client, reply } = setup();
    reply({ ...renewal, runId: otherId });
    await expect(client.heartbeat(runId, heartbeat)).rejects.toMatchObject({
      failure: { kind: 'INVALID_RESPONSE' },
    });
  });

  it.each([
    { runId: otherId },
    { source: JobSource.DJINNI },
    {
      status: 'PARTIAL',
      counts: { ...receipt.counts, rejected: 1, duplicates: 0 },
    },
    { durationMs: 1001 },
    { counts: { ...receipt.counts, fetched: 1, duplicates: 0 } },
  ])(
    'rejects an internally valid but unrelated completion %o',
    async (patch) => {
      const { client, reply } = setup();
      reply({ ...receipt, ...patch });
      await expect(client.complete(runId, complete)).rejects.toMatchObject({
        failure: { kind: 'INVALID_RESPONSE' },
      });
    },
  );

  it('enforces each response schema, including persistence totals', async () => {
    const { client, reply } = setup();
    reply({ sources: null });
    reply({ ...lease, heartbeatIntervalSeconds: 0 });
    reply({ ...renewal, leaseExpiresAt: 'invalid' });
    reply({
      ...receipt,
      persistence: { ...receipt.persistence, jobsCreated: 0 },
    });
    const results = await Promise.allSettled([
      client.getSources(),
      client.acquire(acquire),
      client.heartbeat(runId, heartbeat),
      client.complete(runId, complete),
    ]);
    for (const result of results)
      expect(result).toMatchObject({
        status: 'rejected',
        reason: { failure: { kind: 'INVALID_RESPONSE' } },
      });
  });

  it('preserves a typed lease conflict without retrying or disclosing the response body', async () => {
    const { client, reply, send } = setup();
    reply({ code: 'LEASE_EXPIRED', message: leaseToken }, 409);
    const error = await client
      .complete(runId, complete)
      .catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(BackendApiError);
    expect(error).toMatchObject({
      failure: { kind: 'HTTP', status: 409, code: 'LEASE_EXPIRED' },
    });
    expect(inspect(error)).not.toContain(leaseToken);
    expect(send).toHaveBeenCalledOnce();
  });
});

describe('Completion counters over JSON', () => {
  it('accepts the unsigned zero returned for a serialized negative zero', async () => {
    const { client, reply, send } = setup();
    const input = structuredClone(complete);
    input.result.counts.rejected = -0;
    reply(receipt);
    await expect(client.complete(runId, input)).resolves.toEqual(receipt);
    expect(
      JSON.parse(String(send.mock.calls[0][0].data)).result.counts.rejected,
    ).toBe(0);
    expect(input.result.counts.rejected).toBe(-0);
  });
});

describe('Client and transport boundary', () => {
  /** Fail closed if a test accidentally reaches networking or configuration. */
  function isolatedClient() {
    const transport = new BackendApiTransportService({
      getConfig: () => {
        throw new Error('Unexpected configuration read');
      },
    });
    const request = vi.spyOn(transport, 'request');
    return { client: new BackendApiClientService(transport), request };
  }

  it('rejects invalid requests before consulting the transport', async () => {
    const { client, request } = isolatedClient();
    const invalidRequest = { failure: { kind: 'INVALID_REQUEST' } };
    await expect(
      client.acquire({ ...acquire, leaseToken: leaseToken + '\n' }),
    ).rejects.toMatchObject(invalidRequest);
    await expect(
      client.heartbeat(runId, { leaseToken: leaseToken.toUpperCase() }),
    ).rejects.toMatchObject(invalidRequest);
    const unsafe = structuredClone(complete);
    unsafe.result.jobs[0].url = 'https://example.org/a\0b';
    await expect(client.complete(runId, unsafe)).rejects.toMatchObject(
      invalidRequest,
    );
    expect(request).not.toHaveBeenCalled();
  });

  it.each([
    ['sources', new BackendApiError({ kind: 'HTTP', status: 401 })],
    [
      'acquire',
      new BackendApiError({
        kind: 'HTTP',
        status: 409,
        code: 'SOURCE_ALREADY_RUNNING',
      }),
    ],
    [
      'heartbeat',
      new BackendApiError({
        kind: 'HTTP',
        status: 403,
        code: 'LEASE_TOKEN_INVALID',
      }),
    ],
    ['complete', new BackendApiError({ kind: 'PAYLOAD_TOO_LARGE' })],
  ] as const)(
    'propagates %s failures without wrapping or retries',
    async (operation, error) => {
      const { client, request } = isolatedClient();
      request.mockRejectedValue(error);
      const calls = {
        sources: () => client.getSources(),
        acquire: () => client.acquire(acquire),
        heartbeat: () => client.heartbeat(runId, heartbeat),
        complete: () => client.complete(runId, complete),
      };
      await expect(calls[operation]()).rejects.toBe(error);
      expect(request).toHaveBeenCalledOnce();
      expect(request.mock.calls[0][0].operation).toBe(operation);
    },
  );

  it('automatically replays the serialized completion after a timeout even if the caller mutates its input', async () => {
    const { client, reply, send } = setup();
    const wait = vi.spyOn(timers, 'delay').mockResolvedValue();
    send.mockRejectedValueOnce(new axios.AxiosError('timeout', 'ETIMEDOUT'));
    reply({ ...receipt, replayed: true });
    const input = structuredClone(complete);
    const operation = client.complete(runId, input);
    input.result.jobs[0].title = 'Different title';
    await expect(operation).resolves.toEqual({
      ...receipt,
      replayed: true,
    });
    expect(send).toHaveBeenCalledTimes(2);
    expect(wait).toHaveBeenCalledOnce();
    const [first, second] = send.mock.calls.map(([options]) => options);
    expect(second.url).toBe(first.url);
    expect(second.data).toBe(first.data);
    expect(JSON.parse(String(second.data))).toEqual(complete);
  });

  it.each([408, 500, 502, 503, 504])(
    'recovers from HTTP %i with bounded backoff',
    async (status) => {
      const { client, send, reply } = setup();
      const wait = vi.spyOn(timers, 'delay').mockResolvedValue();
      vi.spyOn(Math, 'random').mockReturnValue(0.5);
      reply({}, status);
      send.mockRejectedValueOnce(
        new axios.AxiosError('socket closed', 'ECONNRESET'),
      );
      reply({ ...lease, replayed: true });
      await expect(client.acquire(acquire)).resolves.toEqual({
        ...lease,
        replayed: true,
      });
      expect(wait.mock.calls).toEqual([[300], [550]]);
      const bodies = send.mock.calls.map(([options]) => options.data);
      expect(bodies).toHaveLength(3);
      expect(new Set(bodies).size).toBe(1);
      expect(JSON.parse(String(bodies[0]))).toEqual(acquire);
    },
  );

  it.each([
    [429, '5', 5000],
    [503, '2', 2000],
    [429, '0', 250],
  ] as const)(
    'honors Retry-After %i/%s before renewing',
    async (status, header, ms) => {
      const { client, send, reply } = setup();
      const wait = vi.spyOn(timers, 'delay').mockResolvedValue();
      vi.spyOn(Math, 'random').mockReturnValue(0);
      send.mockResolvedValueOnce({
        status,
        headers: { 'retry-after': header },
        data: '{}',
      });
      reply(renewal);
      await expect(client.heartbeat(runId, heartbeat)).resolves.toEqual(
        renewal,
      );
      expect(wait.mock.calls).toEqual([[ms]]);
      const [first, next] = send.mock.calls.map(([options]) => options);
      expect([next.url, next.data]).toEqual([first.url, first.data]);
    },
  );

  it.each([
    [429, {}],
    [429, { 'retry-after': 'invalid' }],
    [503, { 'retry-after': '6' }],
  ] as const)(
    'stops when the retry window is unavailable or excessive',
    async (status, headers) => {
      const { client, send } = setup();
      const wait = vi.spyOn(timers, 'delay').mockResolvedValue();
      send.mockResolvedValueOnce({ status, headers, data: '{}' });
      await expect(client.getSources()).rejects.toMatchObject({
        failure: { kind: 'HTTP', status },
      });
      expect(send).toHaveBeenCalledOnce();
      expect(wait).not.toHaveBeenCalled();
    },
  );

  it('propagates the last error on exhaustion and gives a later call its own budget', async () => {
    const { client, request } = isolatedClient();
    const wait = vi.spyOn(timers, 'delay').mockResolvedValue();
    const transient = new BackendApiError({ kind: 'NETWORK' });
    const last = new BackendApiError({ kind: 'TIMEOUT' });
    request
      .mockRejectedValueOnce(transient)
      .mockRejectedValueOnce(transient)
      .mockRejectedValueOnce(last)
      .mockRejectedValueOnce(transient)
      .mockResolvedValueOnce({ sources: [] });
    await expect(client.getSources()).rejects.toBe(last);
    expect(request).toHaveBeenCalledTimes(3);
    expect(wait).toHaveBeenCalledTimes(2);
    await expect(client.getSources()).resolves.toEqual({ sources: [] });
    expect(request).toHaveBeenCalledTimes(5);
  });

  it('propagates unexpected errors without making a second attempt', async () => {
    const { client, request } = isolatedClient();
    const error = new Error('Unexpected transport failure');
    request.mockRejectedValueOnce(error);
    await expect(client.getSources()).rejects.toBe(error);
    expect(request).toHaveBeenCalledOnce();
  });

  it('rejects a different partition of the same number of fetched records', async () => {
    const { client, reply } = setup();
    reply({
      ...receipt,
      counts: { fetched: 2, normalized: 2, rejected: 0, duplicates: 0 },
      persistence: { ...receipt.persistence, jobsFound: 2, jobsSkipped: 1 },
    });
    await expect(client.complete(runId, complete)).rejects.toMatchObject({
      failure: { kind: 'INVALID_RESPONSE' },
    });

    const counts = { fetched: 3, normalized: 1, rejected: 1, duplicates: 1 };
    const input = {
      leaseToken,
      result: {
        ...complete.result,
        status: 'PARTIAL',
        counts,
        issues: [
          {
            stage: 'VALIDATE',
            code: 'INVALID_NORMALIZED_JOB',
            message: 'invalid',
            rawIndex: 1,
          },
        ],
      },
    } satisfies CompleteScrapeRunInput;
    reply({
      ...receipt,
      status: 'PARTIAL',
      counts: { ...counts, rejected: 2, duplicates: 0 },
    });
    await expect(client.complete(runId, input)).rejects.toMatchObject({
      failure: { kind: 'INVALID_RESPONSE' },
    });
  });

  it('preserves a known fetch size when every vacancy is rejected', async () => {
    const { client, reply } = setup();
    const counts = { fetched: 1, normalized: 0, rejected: 1, duplicates: 0 };
    const input = {
      leaseToken,
      result: {
        ...complete.result,
        status: 'FAILED',
        counts,
        jobs: [],
        issues: [
          {
            stage: 'VALIDATE',
            code: 'INVALID_NORMALIZED_JOB',
            message: 'invalid',
            rawIndex: 0,
          },
        ],
      },
    } satisfies CompleteScrapeRunInput;
    const expected = {
      ...receipt,
      status: 'FAILED',
      counts,
      persistence: { ...receipt.persistence, jobsFound: 0, jobsCreated: 0 },
    };
    reply(expected);
    await expect(client.complete(runId, input)).resolves.toEqual(expected);
    reply({ ...expected, counts: { ...counts, fetched: null, rejected: 0 } });
    await expect(client.complete(runId, input)).rejects.toMatchObject({
      failure: { kind: 'INVALID_RESPONSE' },
    });
  });
});
