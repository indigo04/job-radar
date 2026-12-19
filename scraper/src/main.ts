import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { HttpService } from './http/http.service.js';
import { runTick } from './scraper/scheduled-tick.js';
import { AppModule } from './app.module.js';

import { parseScraperCommand } from './scraper/scraper-cli.js';

import { ScraperService } from './scraper/scraper.service.js';

import { ScraperConfigService } from './scraper/scraper-config.service.js';

import { ScraperScheduler } from './scraper/scraper.scheduler.js';

import { AdapterRegistryService } from './adapters/adapter-registry.service.js';

/**
 * Run the selected CLI mode, preserve signal exit codes and release the Nest context
 * on shutdown.
 */
async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');

  const command = parseScraperCommand(process.argv.slice(2));

  const app = await NestFactory.createApplicationContext(AppModule, {
    abortOnError: false,
  });

  let notifyShutdown!: () => void;

  const shutdown = new Promise<void>((resolve) => {
    notifyShutdown = resolve;
  });

  const onSigint = (): void => {
    process.exitCode = 130;
    notifyShutdown();
  };

  const onSigterm = (): void => {
    process.exitCode = 143;
    notifyShutdown();
  };

  process.on('SIGINT', onSigint);
  process.on('SIGTERM', onSigterm);

  try {
    const config = app.get(ScraperConfigService);

    const settings = config.getConfig();

    switch (command.mode) {
      case 'PLAN': {
        const registry = app.get(AdapterRegistryService);

        console.log('\n=== SCRAPER PLAN ===');

        console.dir({
          mode: command.mode,

          enabledSources: settings.enabledSources,

          registeredSources: registry.getSources(),

          schedulerEnabled: settings.schedulerEnabled,

          intervalMinutes: settings.intervalMinutes,

          networkRequests: false,
        });

        return;
      }

      case 'WATCH':
      case 'FALLBACK': {
        const ok = await runTick(
          command.mode,
          settings.enabledSources,
          app.get(ScraperService),
          app.get(HttpService),
        );
        if (!ok && !process.exitCode) process.exitCode = 1;
        return;
      }

      case 'ONCE': {
        const scraper = app.get(ScraperService);

        const sources =
          command.sources.length > 0
            ? command.sources
            : settings.enabledSources;

        const result = await scraper.execute({
          sources,
          trigger: 'MANUAL',
        });

        logger.log({
          event: 'scrape.manual.finished',

          status: result.status,
          durationMs: result.durationMs,

          counts: result.counts,
        });

        if (!process.exitCode) {
          process.exitCode = result.status === 'SUCCESS' ? 0 : 1;
        }

        return;
      }

      case 'SCHEDULE': {
        const scheduler = app.get(ScraperScheduler);

        if (!scheduler.start()) {
          throw new Error(
            'Cannot start scheduler. ' + 'Check SCRAPER_SCHEDULER_ENABLED.',
          );
        }

        logger.log({
          event: 'scrape.scheduler.started',

          sources: settings.enabledSources,

          intervalMinutes: settings.intervalMinutes,
        });

        try {
          await shutdown;
        } finally {
          await scheduler.stop();
        }

        return;
      }
    }
  } finally {
    process.off('SIGINT', onSigint);
    process.off('SIGTERM', onSigterm);

    await app.close();
  }
}

bootstrap().catch((error: unknown) => {
  console.error(error);

  if (!process.exitCode) {
    process.exitCode = 1;
  }
});
