import { NotificationWorker } from '../notifications/notification-worker.js';
import { MatchingService } from '../matching/matching.service.js';
import 'reflect-metadata';

import { Controller, Get, type INestApplication } from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import { InternalSourcesService } from './internal-sources.service.js';
import { Test } from '@nestjs/testing';
import { TransactionalIngestionService } from './ingestion/transactional-ingestion.service.js';
import request from 'supertest';
import { ScrapeRunLeaseService } from './lease/scrape-run-lease.service.js';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { InternalApiModule } from './internal-api.module.js';

const VALID_KEY = 'a'.repeat(64);
const INVALID_KEY = 'b'.repeat(64);

const ENDPOINT = '/api/v1/internal/health';

@Controller('public-test')
class PublicTestController {
  @Get()
  getPublic() {
    return {
      status: 'ok',
    };
  }
}

describe('Internal API authentication', () => {
  let app: INestApplication;

  let configuredKey: string | undefined;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [InternalApiModule],

      controllers: [PublicTestController],
    })
      .overrideProvider(ConfigService)
      .useValue({
        get: (name: string) =>
          name === 'INTERNAL_API_KEY' ? configuredKey : undefined,
      })
      .overrideProvider(ScrapeRunLeaseService)
      .useValue({})
      .overrideProvider(InternalSourcesService)
      .useValue({})
      .overrideProvider(MatchingService)
      .useValue({})
      .overrideProvider(NotificationWorker)
      .useValue({})
      .overrideProvider(TransactionalIngestionService)
      .useValue({})
      .compile();

    app = moduleRef.createNestApplication();

    app.setGlobalPrefix('api/v1');

    await app.init();
  });

  beforeEach(() => {
    configuredKey = VALID_KEY;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('accepts a valid API key', async () => {
    const response = await request(app.getHttpServer())
      .get(ENDPOINT)
      .set('Authorization', `Bearer ${VALID_KEY}`)
      .expect(200);

    expect(response.body).toEqual({
      status: 'ok',
    });
  });

  it('accepts a case-insensitive Bearer scheme', async () => {
    await request(app.getHttpServer())
      .get(ENDPOINT)
      .set('Authorization', `bearer ${VALID_KEY}`)
      .expect(200);
  });

  it('rejects missing authorization headers', async () => {
    const response = await request(app.getHttpServer())
      .get(ENDPOINT)
      .expect(401);

    expect(response.body).toMatchObject({
      statusCode: 401,

      message: 'Invalid internal API credentials',
    });
  });

  it.each([
    ['incorrect API key', `Bearer ${INVALID_KEY}`],
    ['incorrect authentication scheme', `Basic ${VALID_KEY}`],
    ['invalid key length', 'Bearer abc'],
    ['unexpected additional token', `Bearer ${VALID_KEY} extra`],
  ])('rejects %s', async (_name, authorization) => {
    const response = await request(app.getHttpServer())
      .get(ENDPOINT)
      .set('Authorization', authorization)
      .expect(401);

    expect(response.body).toMatchObject({
      statusCode: 401,

      message: 'Invalid internal API credentials',
    });
  });

  it.each([undefined, 'invalid-server-key'])(
    'rejects requests with invalid server configuration',
    async (value) => {
      configuredKey = value;

      await request(app.getHttpServer())
        .get(ENDPOINT)
        .set('Authorization', `Bearer ${VALID_KEY}`)
        .expect(401);
    },
  );

  it('does not restrict public controllers', async () => {
    configuredKey = undefined;

    const response = await request(app.getHttpServer())
      .get('/api/v1/public-test')
      .expect(200);

    expect(response.body).toEqual({
      status: 'ok',
    });
  });
});
