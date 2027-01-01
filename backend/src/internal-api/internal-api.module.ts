import { PublicationChecksController } from './publication-checks.controller.js';
import { ScraperWatchdog } from '../notifications/scraper-monitor.js';
import { NotificationWorker } from '../notifications/notification-worker.js';
import { NotificationQueue } from '../notifications/notification-queue.js';
import { MatchingService } from '../matching/matching.service.js';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JobPersistenceService } from './ingestion/job-persistence.service.js';
import { InternalApiKeyGuard } from './guards/internal-api-key.guard.js';
import { SkillPersistenceService } from './ingestion/skill-persistence.service.js';
import { TransactionalIngestionService } from './ingestion/transactional-ingestion.service.js';
import { JobIngestionPersistenceService } from './ingestion/job-ingestion-persistence.service.js';
import { InternalHealthController } from './internal-health.controller.js';

import { InternalSourcesController } from './internal-sources.controller.js';

import { InternalSourcesService } from './internal-sources.service.js';

import { InternalScrapeRunsController } from './internal-scrape-runs.controller.js';

import { LeaseConfigService } from './lease/lease-config.service.js';

import { ScrapeRunLeaseService } from './lease/scrape-run-lease.service.js';

/**
 * Register protected source, lease and completion routes with their persistence
 * services.
 */
@Module({
  imports: [ConfigModule],

  controllers: [
    PublicationChecksController,
    InternalHealthController,
    InternalSourcesController,
    InternalScrapeRunsController,
  ],

  providers: [
    InternalApiKeyGuard,
    LeaseConfigService,
    ScrapeRunLeaseService,
    InternalSourcesService,
    MatchingService,
    NotificationQueue,
    NotificationWorker,
    ScraperWatchdog,
    JobPersistenceService,
    SkillPersistenceService,
    JobIngestionPersistenceService,
    TransactionalIngestionService,
  ],

  exports: [
    MatchingService,
    NotificationQueue,
    NotificationWorker,
    InternalApiKeyGuard,
    LeaseConfigService,
    ScrapeRunLeaseService,
  ],
})
export class InternalApiModule {}
