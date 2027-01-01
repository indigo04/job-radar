import { checkStartup } from './deployment/production.js';
import { setupSwagger } from './openapi/swagger.js';
import { ScraperWatchdog } from './notifications/scraper-monitor.js';
import { NotificationWorker } from './notifications/notification-worker.js';
import { NestFactory } from '@nestjs/core';

import type { NestExpressApplication } from '@nestjs/platform-express';

import { ConfigModule } from '@nestjs/config';
import { observeRuntime } from './observe.js';

import { INGESTION_LIMITS } from './internal-api/schemas/ingestion.limits.js';

/**
 * Start the versioned HTTP server with bounded JSON requests, credentialed CORS and
 * shutdown hooks.
 */
async function bootstrap(): Promise<void> {
  await ConfigModule.envVariablesLoaded;
  checkStartup(process.env);
  const { root, instrument } = observeRuntime(process.env);
  const app = await NestFactory.create<NestExpressApplication>(root, {
    instrument,
  });

  app.useBodyParser('json', {
    limit: INGESTION_LIMITS.bodyBytes,
  });

  app.enableShutdownHooks();

  app.setGlobalPrefix('api/v1');

  app.enableCors({
    origin: process.env.FRONTEND_URL ?? 'http://localhost:3000',

    credentials: true,
  });

  setupSwagger(app, process.env);
  await app.listen(process.env.PORT ?? 4000, '0.0.0.0');
  app.get(NotificationWorker).start();
  app.get(ScraperWatchdog).start();
}

await bootstrap();
