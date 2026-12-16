import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { parseLeaseConfig, type LeaseConfig } from './lease.config.js';

/** Validate lease timing once during dependency construction. */
@Injectable()
export class LeaseConfigService {
  private readonly config: LeaseConfig;

  constructor(
    @Inject(ConfigService) configService: Pick<ConfigService, 'get'>,
  ) {
    this.config = parseLeaseConfig({
      ttlSeconds: configService.get('SCRAPE_LEASE_TTL_SECONDS'),

      heartbeatSeconds: configService.get('SCRAPE_LEASE_HEARTBEAT_SECONDS'),

      maxLifetimeSeconds: configService.get(
        'SCRAPE_LEASE_MAX_LIFETIME_SECONDS',
      ),
    });
  }

  /** Return the immutable timing policy shared by all lease operations. */
  getConfig(): LeaseConfig {
    return this.config;
  }
}
