import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { HttpModule } from '../http/http.module.js';
import { PublicationMonitor } from './publication-monitor.js';
import { AdaptersModule } from '../adapters/adapters.module.js';

import { ScraperConfigService } from './scraper-config.service.js';

import { ScraperService, SourceExecutorService } from './scraper.service.js';

import { ScraperScheduler } from './scraper.scheduler.js';

import { BackendApiModule } from '../backend-api/backend-api.module.js';

/** Register collection, scheduling and internal API services. */
@Module({
  imports: [HttpModule, ConfigModule, AdaptersModule, BackendApiModule],

  providers: [
    PublicationMonitor,
    ScraperConfigService,
    SourceExecutorService,
    ScraperService,
    ScraperScheduler,
  ],

  exports: [
    ScraperConfigService,
    ScraperService,
    ScraperScheduler,
    BackendApiModule,
  ],
})
export class ScraperModule {}
