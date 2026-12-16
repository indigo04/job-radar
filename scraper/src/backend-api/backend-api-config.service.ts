import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import {
  parseBackendApiConfig,
  type BackendApiConfig,
} from './backend-api.config.js';

/** Load internal API settings lazily so local plans and diagnostics can run offline. */
@Injectable()
export class BackendApiConfigService {
  private config?: BackendApiConfig;

  constructor(
    @Inject(ConfigService)
    private readonly configService: Pick<ConfigService, 'get'>,
  ) {}

  /** Validate once on first successful access and cache the immutable result. */
  getConfig(): BackendApiConfig {
    this.config ??= parseBackendApiConfig({
      apiUrl: this.configService.get<string>('API_URL'),

      apiKey: this.configService.get<string>('INTERNAL_API_KEY'),

      timeoutMs: this.configService.get<string>('SCRAPER_API_TIMEOUT_MS'),

      completionTimeoutMs: this.configService.get<string>(
        'SCRAPER_API_COMPLETION_TIMEOUT_MS',
      ),
    });

    return this.config;
  }
}
