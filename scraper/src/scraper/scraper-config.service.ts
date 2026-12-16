import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { AdapterRegistryService } from '../adapters/adapter-registry.service.js';

import type { JobSource } from '../common/enums/job.enums.js';

import { parseScraperConfig } from './scraper.config.js';

import type { ScraperConfig } from './scraper.config.js';

/**
 * Validate local collection settings against installed adapters when the application
 * starts.
 */
@Injectable()
export class ScraperConfigService {
  private readonly config: ScraperConfig;

  constructor(
    @Inject(ConfigService) configService: Pick<ConfigService, 'get'>,
    @Inject(AdapterRegistryService)
    registry: Pick<AdapterRegistryService, 'has'>,
  ) {
    this.config = parseScraperConfig({
      enabledSources: configService.get<string>('SCRAPER_ENABLED_SOURCES'),

      schedulerEnabled: configService.get<string>('SCRAPER_SCHEDULER_ENABLED'),

      intervalMinutes: configService.get<string>('SCRAPE_INTERVAL_MINUTES'),
    });

    for (const source of this.config.enabledSources) {
      if (!registry.has(source)) {
        throw new Error(`Enabled source has no registered adapter: ${source}`);
      }
    }
  }

  /** Return the validated local source selection and schedule. */
  getConfig(): ScraperConfig {
    return this.config;
  }

  /** Check the configured allowlist independently of adapter availability. */
  isSourceEnabled(source: JobSource): boolean {
    return this.config.enabledSources.includes(source);
  }
}
