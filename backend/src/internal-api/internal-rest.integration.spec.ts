import 'reflect-metadata';

import { Global, Module } from '@nestjs/common';
import { TransactionalIngestionService } from './ingestion/transactional-ingestion.service.js';

import type { IngestionCompletionResult } from './ingestion/ingestion-completion-result.js';
import { ConfigService } from '@nestjs/config';

import type { NestExpressApplication } from '@nestjs/platform-express';

import { Test } from '@nestjs/testing';

import request from 'supertest';

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { PrismaService } from '../prisma/prisma.service.js';

import { InternalApiModule } from './internal-api.module.js';

import { ScrapeRunLeaseService } from './lease/scrape-run-lease.service.js';

import {
  sourceNotFound,
  sourceDisabled,
  sourceAlreadyRunning,
  acquireRequestConflict,
  acquireRequestInactive,
  databaseClockConflict,
  scrapeRunNotFound,
  invalidLeaseToken,
  leaseInactive,
  leaseExpired,
  completionConflict,
  completionSourceMismatch,
} from './lease/lease-errors.js';

import { INGESTION_LIMITS } from './schemas/ingestion.limits.js';

const API_KEY = 'a'.repeat(64);
const LEASE_TOKEN = 'b'.repeat(64);

const RUN_ID = '550e8400-e29b-41d4-a716-446655440000';

const REQUEST_ID = '550e8400-e29b-41d4-a716-446655440001';

const SOURCES_URL = '/api/v1/internal/sources';

const ACQUIRE_URL = '/api/v1/internal/scrape-runs/acquire';

const HEARTBEAT_URL = `/api/v1/internal/scrape-runs/${RUN_ID}/heartbeat`;

const AUTHORIZATION = `Bearer ${API_KEY}`;

const acquireInput = {
  requestId: REQUEST_ID,
  source: 'DJINNI',
  trigger: 'LOCAL',
  leaseToken: LEASE_TOKEN,
};

const heartbeatInput = {
  leaseToken: LEASE_TOKEN,
};

const acquireResponse = {
  runId: RUN_ID,
  requestId: REQUEST_ID,

  source: 'DJINNI' as const,

  startedAt: '2026-12-08T12:00:00.000Z',
  leaseExpiresAt: '2026-12-08T12:05:00.000Z',

  heartbeatIntervalSeconds: 60,

  replayed: false,
};

const heartbeatResponse = {
  runId: RUN_ID,

  leaseExpiresAt: '2026-12-08T12:06:00.000Z',

  heartbeatIntervalSeconds: 60,
};

const COMPLETE_URL = `/api/v1/internal/scrape-runs/${RUN_ID}/complete`;

const completionInput = {
  leaseToken: LEASE_TOKEN,

  result: {
    source: 'DJINNI',
    status: 'SUCCESS',

    startedAt: '2026-12-08T12:00:00.000Z',
    finishedAt: '2026-12-08T12:00:01.000Z',

    durationMs: 1000,

    counts: {
      fetched: 1,
      normalized: 1,
      rejected: 0,
      duplicates: 0,
    },

    jobs: [
      {
        source: 'DJINNI',
        externalId: '123',

        title: 'Junior Developer',
        company: 'Example Company',
        description: 'React development',

        url: 'https://example.com/jobs/123/',

        category: 'FRONTEND',
        seniority: 'JUNIOR',
        workFormat: 'REMOTE',
        employmentType: 'FULL_TIME',
        englishLevel: 'B1',

        skills: ['React', 'TypeScript'],
      },
    ],

    issues: [],
  },
};

const completionResponse: IngestionCompletionResult = {
  runId: RUN_ID,
  requestId: REQUEST_ID,

  source: 'DJINNI',
  status: 'SUCCESS',

  startedAt: '2026-12-08T12:00:00.000Z',
  finishedAt: '2026-12-08T12:00:02.000Z',

  durationMs: 1000,

  counts: {
    fetched: 1,
    normalized: 1,
    rejected: 0,
    duplicates: 0,
  },

  persistence: {
    jobsFound: 1,
    jobsCreated: 1,
    jobsUpdated: 0,
    jobsSkipped: 0,
  },

  replayed: false,
};

const findMany = vi.fn();

const acquire = vi.fn<ScrapeRunLeaseService['acquire']>();

const heartbeat = vi.fn<ScrapeRunLeaseService['heartbeat']>();

const complete = vi.fn<TransactionalIngestionService['complete']>();

@Global()
@Module({
  providers: [
    {
      provide: PrismaService,

      useValue: {
        source: {
          findMany,
        },
      },
    },
  ],

  exports: [PrismaService],
})
class TestPrismaModule {}

describe('Protected internal REST API', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [TestPrismaModule, InternalApiModule],
    })
      .overrideProvider(ConfigService)
      .useValue({
        get: (name: string) =>
          name === 'INTERNAL_API_KEY' ? API_KEY : undefined,
      })
      .overrideProvider(ScrapeRunLeaseService)
      .useValue({
        acquire,
        heartbeat,
      })
      .overrideProvider(TransactionalIngestionService)
      .useValue({
        complete,
      })
      .compile();

    app = moduleRef.createNestApplication<NestExpressApplication>();

    app.setGlobalPrefix('api/v1');

    app.useBodyParser('json', {
      limit: INGESTION_LIMITS.bodyBytes,
    });

    await app.init();
  });

  beforeEach(() => {
    findMany.mockReset();

    findMany.mockResolvedValue([
      {
        id: 'internal-source-id',

        name: 'DJINNI',
        baseUrl: 'https://djinni.co',
        isEnabled: true,

        lastAttemptAt: new Date('2026-12-08T11:00:00.000Z'),

        lastSuccessAt: new Date('2026-12-08T11:01:00.000Z'),
      },
      {
        name: 'JOBICO',
        baseUrl: 'https://jobico.io',
        isEnabled: false,

        lastAttemptAt: null,
        lastSuccessAt: null,
      },
    ]);

    acquire.mockReset();
    acquire.mockResolvedValue(acquireResponse);

    heartbeat.mockReset();
    heartbeat.mockResolvedValue(heartbeatResponse);

    complete.mockReset();
    complete.mockResolvedValue(completionResponse);
  });

  afterAll(async () => {
    await app?.close();
  });

  // ===============================================
  // 1. Sources endpoint.
  // ===============================================

  it('returns enabled and disabled sources with serialized timestamps', async () => {
    const response = await request(app.getHttpServer())
      .get(SOURCES_URL)
      .set('Authorization', AUTHORIZATION)
      .expect(200)
      .expect('Cache-Control', 'no-store');

    expect(response.body).toEqual({
      sources: [
        {
          name: 'DJINNI',
          baseUrl: 'https://djinni.co',
          isEnabled: true,

          lastAttemptAt: '2026-12-08T11:00:00.000Z',

          lastSuccessAt: '2026-12-08T11:01:00.000Z',
        },
        {
          name: 'JOBICO',
          baseUrl: 'https://jobico.io',
          isEnabled: false,

          lastAttemptAt: null,
          lastSuccessAt: null,
        },
      ],
    });

    expect(findMany).toHaveBeenCalledExactlyOnceWith({
      select: {
        name: true,
        baseUrl: true,
        isEnabled: true,
        lastAttemptAt: true,
        lastSuccessAt: true,
      },

      orderBy: {
        name: 'asc',
      },
    });
  });

  // ===============================================
  // 2. Authentication.
  // ===============================================

  it.each([
    ['GET', SOURCES_URL],
    ['POST', ACQUIRE_URL],
    ['POST', HEARTBEAT_URL],
  ] as const)('rejects unauthenticated %s %s', async (method, url) => {
    const client = request(app.getHttpServer());

    const operation =
      method === 'GET' ? client.get(url) : client.post(url).send({});

    await operation.expect(401);

    expect(findMany).not.toHaveBeenCalled();
    expect(acquire).not.toHaveBeenCalled();
    expect(heartbeat).not.toHaveBeenCalled();
  });

  it('rejects an incorrect internal API key', async () => {
    await request(app.getHttpServer())
      .post(ACQUIRE_URL)
      .set('Authorization', `Bearer ${'c'.repeat(64)}`)
      .send(acquireInput)
      .expect(401);

    expect(acquire).not.toHaveBeenCalled();
  });

  // ===============================================
  // 3. Acquire endpoint.
  // ===============================================

  it('passes validated acquire input to the lease service', async () => {
    const response = await request(app.getHttpServer())
      .post(ACQUIRE_URL)
      .set('Authorization', AUTHORIZATION)
      .send(acquireInput)
      .expect(200)
      .expect('Cache-Control', 'no-store');

    expect(response.body).toEqual(acquireResponse);

    expect(acquire).toHaveBeenCalledExactlyOnceWith(acquireInput);
  });

  it('returns HTTP 200 for an idempotent acquire replay', async () => {
    const replayed = {
      ...acquireResponse,
      replayed: true,
    };

    acquire.mockResolvedValueOnce(replayed);

    const response = await request(app.getHttpServer())
      .post(ACQUIRE_URL)
      .set('Authorization', AUTHORIZATION)
      .send(acquireInput)
      .expect(200);

    expect(response.body).toEqual(replayed);
  });

  it.each([
    [
      'invalid request ID',
      {
        ...acquireInput,
        requestId: 'invalid',
      },
    ],
    [
      'unknown source',
      {
        ...acquireInput,
        source: 'UNKNOWN',
      },
    ],
    [
      'invalid lease token',
      {
        ...acquireInput,
        leaseToken: 'invalid',
      },
    ],
    [
      'unexpected property',
      {
        ...acquireInput,
        status: 'RUNNING',
      },
    ],
  ])(
    'rejects acquire with %s before calling the service',
    async (_name, input) => {
      const response = await request(app.getHttpServer())
        .post(ACQUIRE_URL)
        .set('Authorization', AUTHORIZATION)
        .send(input)
        .expect(400);

      expect(response.body).toMatchObject({
        code: 'VALIDATION_FAILED',
        issues: expect.any(Array),
      });

      expect(acquire).not.toHaveBeenCalled();
    },
  );

  // ===============================================
  // 4. Heartbeat endpoint.
  // ===============================================

  it('passes validated run ID and heartbeat input to the service', async () => {
    const response = await request(app.getHttpServer())
      .post(HEARTBEAT_URL)
      .set('Authorization', AUTHORIZATION)
      .send(heartbeatInput)
      .expect(200)
      .expect('Cache-Control', 'no-store');

    expect(response.body).toEqual(heartbeatResponse);

    expect(heartbeat).toHaveBeenCalledExactlyOnceWith(RUN_ID, heartbeatInput);
  });

  it('rejects an invalid run ID', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/internal/scrape-runs/invalid/heartbeat')
      .set('Authorization', AUTHORIZATION)
      .send(heartbeatInput)
      .expect(400);

    expect(response.body.code).toBe('VALIDATION_FAILED');

    expect(heartbeat).not.toHaveBeenCalled();
  });

  it.each([
    {
      leaseToken: 'invalid',
    },
    {
      ...heartbeatInput,
      leaseExpiresAt: '2099-01-01T00:00:00Z',
    },
  ])('rejects invalid heartbeat body %#', async (input) => {
    const response = await request(app.getHttpServer())
      .post(HEARTBEAT_URL)
      .set('Authorization', AUTHORIZATION)
      .send(input)
      .expect(400);

    expect(response.body.code).toBe('VALIDATION_FAILED');

    expect(heartbeat).not.toHaveBeenCalled();
  });

  // ===============================================
  // 5. Acquire exception propagation.
  // ===============================================

  it.each([
    [sourceNotFound, 404, 'SOURCE_NOT_FOUND'],
    [sourceDisabled, 409, 'SOURCE_DISABLED'],
    [sourceAlreadyRunning, 409, 'SOURCE_ALREADY_RUNNING'],
    [acquireRequestConflict, 409, 'ACQUIRE_REQUEST_CONFLICT'],
    [acquireRequestInactive, 409, 'ACQUIRE_REQUEST_INACTIVE'],
    [databaseClockConflict, 503, 'DATABASE_CLOCK_CONFLICT'],
  ] as const)(
    'propagates acquire exception %#',
    async (createError, status, code) => {
      acquire.mockRejectedValueOnce(createError());

      const response = await request(app.getHttpServer())
        .post(ACQUIRE_URL)
        .set('Authorization', AUTHORIZATION)
        .send(acquireInput)
        .expect(status);

      expect(response.body.code).toBe(code);

      expect(JSON.stringify(response.body)).not.toContain(LEASE_TOKEN);

      expect(JSON.stringify(response.body)).not.toContain(API_KEY);
    },
  );

  // ===============================================
  // 6. Heartbeat exception propagation.
  // ===============================================

  it.each([
    [invalidLeaseToken, 403, 'LEASE_TOKEN_INVALID'],
    [scrapeRunNotFound, 404, 'SCRAPE_RUN_NOT_FOUND'],
    [leaseInactive, 409, 'LEASE_INACTIVE'],
    [leaseExpired, 409, 'LEASE_EXPIRED'],
    [sourceDisabled, 409, 'SOURCE_DISABLED'],
  ] as const)(
    'propagates heartbeat exception %#',
    async (createError, status, code) => {
      heartbeat.mockRejectedValueOnce(createError());

      const response = await request(app.getHttpServer())
        .post(HEARTBEAT_URL)
        .set('Authorization', AUTHORIZATION)
        .send(heartbeatInput)
        .expect(status);

      expect(response.body.code).toBe(code);

      expect(JSON.stringify(response.body)).not.toContain(LEASE_TOKEN);

      expect(JSON.stringify(response.body)).not.toContain(API_KEY);
    },
  );

  // ===============================================
  // 7. HTTP body parser.
  // ===============================================

  it('rejects malformed JSON', async () => {
    await request(app.getHttpServer())
      .post(ACQUIRE_URL)
      .set('Authorization', AUTHORIZATION)
      .set('Content-Type', 'application/json')
      .send('{"requestId":')
      .expect(400);

    expect(acquire).not.toHaveBeenCalled();
  });

  it('rejects JSON exceeding the configured body limit', async () => {
    await request(app.getHttpServer())
      .post(ACQUIRE_URL)
      .set('Authorization', AUTHORIZATION)
      .send({
        padding: 'x'.repeat(INGESTION_LIMITS.bodyBytes),
      })
      .expect(413);

    expect(acquire).not.toHaveBeenCalled();
  });

  // ===============================================
  // 8. Completion authentication.
  // ===============================================

  it('rejects unauthenticated completion', async () => {
    await request(app.getHttpServer())
      .post(COMPLETE_URL)
      .send(completionInput)
      .expect(401);

    expect(complete).not.toHaveBeenCalled();
  });

  it('rejects completion with an incorrect API key', async () => {
    await request(app.getHttpServer())
      .post(COMPLETE_URL)
      .set('Authorization', `Bearer ${'c'.repeat(64)}`)
      .send(completionInput)
      .expect(401);

    expect(complete).not.toHaveBeenCalled();
  });

  // ===============================================
  // 9. Successful completion.
  // ===============================================

  it('passes validated completion input to the ingestion service', async () => {
    const response = await request(app.getHttpServer())
      .post(COMPLETE_URL)
      .set('Authorization', AUTHORIZATION)
      .send(completionInput)
      .expect(200)
      .expect('Cache-Control', 'no-store');

    expect(response.body).toEqual(completionResponse);

    expect(complete).toHaveBeenCalledExactlyOnceWith(RUN_ID, completionInput);

    expect(JSON.stringify(response.body)).not.toContain(LEASE_TOKEN);

    expect(JSON.stringify(response.body)).not.toContain(API_KEY);
  });

  it('returns original persistence counters for completion replay', async () => {
    const replayed = {
      ...completionResponse,
      replayed: true,
    };

    complete.mockResolvedValueOnce(replayed);

    const response = await request(app.getHttpServer())
      .post(COMPLETE_URL)
      .set('Authorization', AUTHORIZATION)
      .send(completionInput)
      .expect(200);

    expect(response.body).toEqual(replayed);

    expect(response.body.persistence.jobsCreated).toBe(1);

    expect(response.body.persistence.jobsSkipped).toBe(0);

    expect(complete).toHaveBeenCalledExactlyOnceWith(RUN_ID, completionInput);
  });

  // ===============================================
  // 10. Completion validation.
  // ===============================================

  it('rejects completion with an invalid run ID', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/internal/scrape-runs/invalid/complete')
      .set('Authorization', AUTHORIZATION)
      .send(completionInput)
      .expect(400);

    expect(response.body.code).toBe('VALIDATION_FAILED');

    expect(complete).not.toHaveBeenCalled();
  });

  it.each([
    [
      'missing lease token',
      {
        result: completionInput.result,
      },
    ],
    [
      'invalid lease token',
      {
        ...completionInput,
        leaseToken: 'invalid',
      },
    ],
    [
      'invalid execution counters',
      {
        ...completionInput,

        result: {
          ...completionInput.result,

          counts: {
            ...completionInput.result.counts,
            normalized: 0,
          },
        },
      },
    ],
    [
      'unexpected property',
      {
        ...completionInput,
        completionHash: 'a'.repeat(64),
      },
    ],
    [
      'unsupported execution status',
      {
        ...completionInput,

        result: {
          ...completionInput.result,
          status: 'SKIPPED',
        },
      },
    ],
  ])(
    'rejects completion with %s before calling the service',
    async (_name, input) => {
      const response = await request(app.getHttpServer())
        .post(COMPLETE_URL)
        .set('Authorization', AUTHORIZATION)
        .send(input)
        .expect(400);

      expect(response.body).toMatchObject({
        code: 'VALIDATION_FAILED',
        issues: expect.any(Array),
      });

      expect(complete).not.toHaveBeenCalled();
    },
  );

  // ===============================================
  // 11. Completion exception propagation.
  // ===============================================

  it.each([
    [scrapeRunNotFound, 404, 'SCRAPE_RUN_NOT_FOUND'],
    [invalidLeaseToken, 403, 'LEASE_TOKEN_INVALID'],

    [completionConflict, 409, 'COMPLETION_CONFLICT'],

    [completionSourceMismatch, 409, 'COMPLETION_SOURCE_MISMATCH'],

    [leaseInactive, 409, 'LEASE_INACTIVE'],
    [leaseExpired, 409, 'LEASE_EXPIRED'],
    [sourceDisabled, 409, 'SOURCE_DISABLED'],

    [databaseClockConflict, 503, 'DATABASE_CLOCK_CONFLICT'],
  ] as const)(
    'propagates completion exception %#',
    async (createError, status, code) => {
      complete.mockRejectedValueOnce(createError());

      const response = await request(app.getHttpServer())
        .post(COMPLETE_URL)
        .set('Authorization', AUTHORIZATION)
        .send(completionInput)
        .expect(status);

      expect(response.body.code).toBe(code);

      expect(JSON.stringify(response.body)).not.toContain(LEASE_TOKEN);

      expect(JSON.stringify(response.body)).not.toContain(API_KEY);
    },
  );
});
