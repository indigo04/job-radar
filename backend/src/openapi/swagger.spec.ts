import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { AppModule } from '../app.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { INGESTION_LIMITS } from '../internal-api/schemas/ingestion.limits.js';
import { setupSwagger } from './swagger.js';

/** Use Nest's HTTP adapter with no database connection or background deliveries. */
async function fixture(env: NodeJS.ProcessEnv) {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue({})
    .compile();
  const app = module.createNestApplication();
  app.setGlobalPrefix('api/v1');
  setupSwagger(app, env);
  await app.init();
  return app;
}

describe('OpenAPI delivery', () => {
  let app: INestApplication;
  afterEach(async () => {
    vi.unstubAllEnvs();
    await app.close();
  });

  it('serves a local UI and JSON without publishing keys or changing guards', async () => {
    vi.stubEnv('INTERNAL_API_KEY', 'a'.repeat(64));
    vi.stubEnv('GOOGLE_CLIENT_SECRET', 'test-secret-marker');
    app = await fixture({});
    const http = request(app.getHttpServer());
    await http
      .get('/api/docs')
      .expect(200)
      .expect(/JobRadar API/);
    await http
      .get('/api/docs/swagger-ui.css')
      .expect(200)
      .expect('Content-Type', /css/);
    const js = await http.get('/api/docs/swagger-ui-init.js').expect(200);
    expect(js.text).toContain('JobRadar API');
    expect(js.text).not.toContain('test-secret-marker');
    await http.get('/api/v1/internal/sources').expect(401);
    const response = await http.get('/api/docs/openapi.json').expect(200);
    expect(response.text).not.toContain('a'.repeat(64));
    expect(response.text).not.toContain('test-secret-marker');
    const { paths, components, openapi } = response.body;
    expect(openapi).toBe('3.0.3');
    expect(paths['/api/v1/sources/health'].get.security).toEqual([
      { OwnerSession: [] },
      { SecureOwnerSession: [] },
    ]);
    expect(paths['/api/v1/jobs'].get.security).toEqual([
      { OwnerSession: [] },
      { SecureOwnerSession: [] },
      { ReadKey: [] },
    ]);
    expect(paths['/api/v1/jobs'].get.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'pageSize',
          required: false,
          schema: { type: 'integer', minimum: 1, maximum: 100, default: 25 },
        }),
        expect.objectContaining({
          name: 'view',
          schema: {
            type: 'string',
            enum: ['active', 'archive'],
            default: 'active',
          },
        }),
        expect.objectContaining({
          name: 'sort',
          schema: {
            type: 'string',
            enum: ['score', 'newest'],
            default: 'newest',
          },
        }),
      ]),
    );
    expect(paths['/api/v1/jobs/{id}'].get.responses[404]).toBeDefined();
    expect(
      paths['/api/v1/auth/google/callback'].get.responses[302].headers[
        'Set-Cookie'
      ],
    ).toBeDefined();
    expect(
      paths['/api/v1/auth/logout'].post.responses[303].headers.Location,
    ).toBeDefined();
    expect(paths['/api/v1/profile'].put.responses[409]).toBeDefined();
    expect(components.securitySchemes.SecureOwnerSession.name).toBe(
      '__Host-jr_session',
    );
    expect(
      components.schemas.Vacancy.properties.history.items.properties.kind.enum,
    ).toEqual(['FIRST_SEEN', 'CLOSED', 'REOPENED', 'REPUBLISHED']);
    expect(components.schemas.Vacancy.properties.currency.enum).toContain(null);
    expect(
      components.schemas.ProfileSnapshot.properties.version.minLength,
    ).toBe(64);
    const completion = paths['/api/v1/internal/scrape-runs/{id}/complete'].post;
    expect(completion.security).toEqual([{ IngestionKey: [] }]);
    expect(completion.requestBody.content['application/json'].schema.$ref).toBe(
      '#/components/schemas/CompleteRequest',
    );
    expect(completion.responses[409].description).toContain(
      'COMPLETION_CONFLICT',
    );
    const jobs =
      components.schemas.CompleteRequest.properties.result.properties.jobs;
    expect(jobs.maxItems).toBe(INGESTION_LIMITS.maxJobs);
    expect(jobs.items.properties.description.maxLength).toBe(
      INGESTION_LIMITS.descriptionLength,
    );
    expect(components.schemas.Receipt.properties.replayed.type).toBe('boolean');
  });

  it.each([
    { NODE_ENV: 'production' },
    { NODE_ENV: 'development', SWAGGER_ENABLED: 'false' },
    { SWAGGER_ENABLED: 'invalid' },
  ])('keeps both routes private when disabled', async (env) => {
    app = await fixture(env);
    const http = request(app.getHttpServer());
    await http.get('/api/docs').expect(404);
    await http.get('/api/docs/openapi.json').expect(404);
    await http.get('/api/v1').expect(200);
  });

  it('can explicitly expose the document in a local production image', async () => {
    app = await fixture({ NODE_ENV: 'production', SWAGGER_ENABLED: 'true' });
    await request(app.getHttpServer())
      .get('/api/docs/openapi.json')
      .expect(200);
  });
});
