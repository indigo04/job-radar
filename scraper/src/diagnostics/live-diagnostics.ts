import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { AppModule } from '../app.module.js';

import { AdapterDiagnosticsService } from './adapter-diagnostics.service.js';

import { selectDiagnosticSources } from './diagnostic-sources.js';

import { runSelectedDiagnostics } from './run-selected-diagnostics.js';

/**
 * Fetch selected providers and close the Nest context even after a diagnostic
 * failure.
 */
async function bootstrap(): Promise<void> {
  const logger = new Logger('LiveDiagnostics');

  const sources = selectDiagnosticSources(process.argv.slice(2));

  logger.log(`Selected sources: ${sources.join(', ')}`);

  const app = await NestFactory.createApplicationContext(AppModule);

  const diagnostics = new AdapterDiagnosticsService();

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
      logger.log('All adapter diagnostics completed');
    }
  } finally {
    await app.close();
  }
}

bootstrap().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
