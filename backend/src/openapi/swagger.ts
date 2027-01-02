import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { errorSchemas, ref } from './common.js';
import { ingestionSchemas } from './ingestion.js';
import { jobSchemas } from './jobs.js';
import { ownerSchemas } from './owner.js';

/** Generate the same document for the interactive UI, JSON consumers and contract checks. */
export function createApiDocument(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle('JobRadar API')
    .setDescription(
      'Owner-only vacancy dashboard and internal scraper API. Start Google sign-in in the browser. Keep server credentials out of frontend code.',
    )
    .setVersion('1.0.0')
    .setOpenAPIVersion('3.0.3')
    .addGlobalResponse({
      status: 500,
      description: 'Unexpected server error.',
      schema: ref('HttpError'),
    })
    .addTag('Service', 'Public API smoke check')
    .addTag('Authentication', 'Google sign-in and browser sessions')
    .addTag('Vacancies', 'Owner session or separate read key')
    .addTag('Source health', 'Owner-only collection history')
    .addTag('Matching profile', 'Owner-only profile editing')
    .addTag(
      'Scraper',
      'Internal service calls. The scraper itself runs as a CLI.',
    )
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        description: 'JOBS_READ_API_KEY for server-side vacancy reads.',
      },
      'ReadKey',
    )
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        description: 'INTERNAL_API_KEY for trusted scraper clients only.',
      },
      'IngestionKey',
    )
    .addCookieAuth('jr_session', undefined, 'OwnerSession')
    .addCookieAuth('__Host-jr_session', undefined, 'SecureOwnerSession')
    .addCookieAuth('jr_flow', undefined, 'SignInFlow')
    .addCookieAuth('__Host-jr_flow', undefined, 'SecureSignInFlow')
    .build();
  const document = SwaggerModule.createDocument(app, config, {
    autoTagControllers: false,
  });
  document.components!.schemas = {
    ...document.components!.schemas,
    ...errorSchemas,
    ...ownerSchemas,
    ...jobSchemas,
    ...ingestionSchemas,
  };
  return document;
}

/** Expose local docs by default and require explicit opt-in in deployed environments. */
export function setupSwagger(app: INestApplication, env: NodeJS.ProcessEnv) {
  const enabled =
    env.SWAGGER_ENABLED ??
    String((env.NODE_ENV ?? 'development') === 'development');
  if (enabled !== 'true') return;
  SwaggerModule.setup('api/docs', app, () => createApiDocument(app), {
    raw: ['json'],
    jsonDocumentUrl: 'api/docs/openapi.json',
    customSiteTitle: 'JobRadar API',
    swaggerOptions: {
      validatorUrl: null,
      persistAuthorization: false,
      deepLinking: true,
    },
  });
}
