import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { resolve } from 'node:path';

import { AppModule } from '../app.module.js';

import { OfflineDiagnosticsService } from './offline-diagnostics.service.js';

import { selectDiagnosticSources } from './diagnostic-sources.js';

import { runSelectedDiagnostics } from './run-selected-diagnostics.js';

/**
 * Require a snapshot directory and run selected adapter comparisons without fetching
 * new data.
 */
async function bootstrap(): Promise<void> {
  const logger = new Logger('OfflineDiagnostics');

  const [inputDirectory, ...sourceArgs] = process.argv.slice(2);

  if (!inputDirectory) {
    throw new Error(
      'Usage: npm run diagnostics:offline -- ' + '<directory> [sources...]',
    );
  }

  const sources = selectDiagnosticSources(sourceArgs);

  logger.log(`Selected sources: ${sources.join(', ')}`);

  const app = await NestFactory.createApplicationContext(AppModule);

  const diagnostics = new OfflineDiagnosticsService(resolve(inputDirectory));

  try {
    const success = await runSelectedDiagnostics(
      app,
      sources,
      diagnostics,
      logger,
    );

    if (!success) {
      process.exitCode = 1;
    } else {
      logger.log('All offline diagnostics completed successfully');
    }
  } finally {
    await app.close();
  }
}

bootstrap().catch((error: unknown) => {
  console.error(error);

  process.exitCode = 1;
});
