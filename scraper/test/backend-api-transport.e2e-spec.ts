import 'reflect-metadata';
import { once } from 'node:events';
import { createServer, type ServerResponse } from 'node:http';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { JobSource } from '../src/common/enums/job.enums.js';
import { BackendApiClientService } from '../src/backend-api/backend-api-client.service.js';
import { BackendApiModule } from '../src/backend-api/backend-api.module.js';
import { BackendApiTransportService } from '../src/backend-api/backend-api-transport.service.js';
import {
  leaseHeartbeatResultSchema,
  sourcesResponseSchema,
} from '../src/backend-api/backend-api.schemas.js';

const apiKey = 'a'.repeat(64);
const leaseToken = 'b'.repeat(64);
const runId = '550e8400-e29b-41d4-a716-446655440000';
const request = {
  operation: 'heartbeat',
  runId,
  body: { leaseToken },
} as const;

/** Exercise Nest injection and the real Axios adapter against an ephemeral loopback server. */
async function fixture(reply: (response: ServerResponse) => void) {
  const received: {
    url?: string;
    method?: string;
    authorization?: string;
    contentType?: string;
    body: string;
  }[] = [];
  const server = createServer((req, res) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk: string) => {
      body += chunk;
    });
    req.on('end', () => {
      received.push({
        url: req.url,
        method: req.method,
        authorization: req.headers.authorization,
        contentType: req.headers['content-type'],
        body,
      });
      reply(res);
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    if (!address || typeof address === 'string')
      throw new Error('Expected a loopback TCP address');
    const moduleRef = await Test.createTestingModule({
      imports: [BackendApiModule],
    })
      .overrideProvider(ConfigService)
      .useValue(
        new ConfigService({
          API_URL: `http://127.0.0.1:${address.port}/api/v1`,
          INTERNAL_API_KEY: apiKey,
          SCRAPER_API_TIMEOUT_MS: '1000',
          SCRAPER_API_COMPLETION_TIMEOUT_MS: '90000',
        }),
      )
      .compile();
    return {
      client: moduleRef.get(BackendApiClientService),
      transport: moduleRef.get(BackendApiTransportService),
      received,
      async close() {
        server.closeAllConnections();
        server.close();
        await moduleRef.close();
      },
    };
  } catch (error) {
    server.close();
    throw error;
  }
}

describe('Backend API over loopback HTTP', () => {
  it('sends the exact authenticated JSON and validates the response', async () => {
    const result = {
      runId,
      leaseExpiresAt: '2026-12-09T01:00:00Z',
      heartbeatIntervalSeconds: 60,
    };
    const f = await fixture((res) => {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(result));
    });
    try {
      await expect(
        f.transport.request(request, leaseHeartbeatResultSchema),
      ).resolves.toEqual(result);
      expect(f.received).toEqual([
        {
          url: `/api/v1/internal/scrape-runs/${runId}/heartbeat`,
          method: 'POST',
          authorization: 'Bearer ' + apiKey,
          contentType: 'application/json',
          body: JSON.stringify(request.body),
        },
      ]);
    } finally {
      await f.close();
    }
  });

  it('does not forward the bearer token or lease body through a redirect', async () => {
    const f = await fixture((res) => {
      res.writeHead(307, { Location: '/unexpected' });
      res.end();
    });
    try {
      await expect(
        f.transport.request(request, leaseHeartbeatResultSchema),
      ).rejects.toMatchObject({ failure: { kind: 'HTTP', status: 307 } });
      expect(f.received).toHaveLength(1);
    } finally {
      await f.close();
    }
  });

  it('ends a stalled response at the deadline without another request', async () => {
    const f = await fixture((res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.write('{"sources":');
    });
    try {
      await expect(
        f.transport.request({ operation: 'sources' }, sourcesResponseSchema),
      ).rejects.toMatchObject({ failure: { kind: 'TIMEOUT' } });
      expect(f.received.map((hit) => hit.url)).toEqual([
        '/api/v1/internal/sources',
      ]);
    } finally {
      await f.close();
    }
  });
});

describe('Backend API client over loopback HTTP', () => {
  it('uses the registry, acquisition, renewal and completion routes for one run', async () => {
    const source = JobSource.DOU;
    const requestId = '550e8400-e29b-41d4-a716-446655440001';
    const startedAt = '2026-12-10T10:00:00Z';
    const finishedAt = '2026-12-10T10:00:01Z';
    const registry = {
      sources: [
        {
          name: source,
          baseUrl: 'https://jobs.dou.ua',
          isEnabled: true,
          lastAttemptAt: null,
          lastSuccessAt: null,
        },
      ],
    };
    const acquisition = {
      source,
      requestId,
      trigger: 'MANUAL',
      leaseToken,
    } as const;
    const renewal = {
      runId,
      leaseExpiresAt: '2026-12-10T10:06:00Z',
      heartbeatIntervalSeconds: 60,
    };
    const lease = {
      ...renewal,
      leaseExpiresAt: '2026-12-10T10:05:00Z',
      requestId,
      source,
      startedAt,
      replayed: false,
    };
    const counts = { fetched: 0, normalized: 0, rejected: 0, duplicates: 0 };
    const completion = {
      leaseToken,
      result: {
        source,
        status: 'SUCCESS',
        startedAt,
        finishedAt,
        durationMs: 1000,
        counts,
        jobs: [],
        issues: [],
      },
    } as const;
    const receipt = {
      runId,
      requestId,
      source,
      status: 'SUCCESS',
      startedAt,
      finishedAt,
      durationMs: 1000,
      counts,
      replayed: false,
      persistence: {
        jobsFound: 0,
        jobsCreated: 0,
        jobsUpdated: 0,
        jobsSkipped: 0,
      },
    };
    const responses = [registry, lease, renewal, receipt];
    const f = await fixture((res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(responses.shift()));
    });
    try {
      await expect(f.client.getSources()).resolves.toEqual(registry);
      const acquired = await f.client.acquire(acquisition);
      expect(acquired).toEqual(lease);
      await expect(
        f.client.heartbeat(acquired.runId, { leaseToken }),
      ).resolves.toEqual(renewal);
      await expect(
        f.client.complete(acquired.runId, completion),
      ).resolves.toEqual(receipt);
      const prefix = '/api/v1/internal';
      expect(
        f.received.map(({ method, url, body }) => [
          method,
          url,
          body && JSON.parse(body),
        ]),
      ).toEqual([
        ['GET', prefix + '/sources', ''],
        ['POST', prefix + '/scrape-runs/acquire', acquisition],
        [
          'POST',
          prefix + '/scrape-runs/' + runId + '/heartbeat',
          { leaseToken },
        ],
        ['POST', prefix + '/scrape-runs/' + runId + '/complete', completion],
      ]);
      for (const hit of f.received)
        expect(hit.authorization).toBe('Bearer ' + apiKey);
    } finally {
      await f.close();
    }
  });
});
