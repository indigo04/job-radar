import { internal, sources } from '../openapi/ingestion.js';
import { Controller, Get, Header, UseGuards } from '@nestjs/common';

import { InternalApiKeyGuard } from './guards/internal-api-key.guard.js';

import { InternalSourcesService } from './internal-sources.service.js';

/** Expose source settings and freshness information to authenticated scrapers. */
@internal
@Controller('internal/sources')
@UseGuards(InternalApiKeyGuard)
export class InternalSourcesController {
  constructor(private readonly sources: InternalSourcesService) {}

  /** Return the source registry, including disabled entries. */
  @Get()
  @sources
  @Header('Cache-Control', 'no-store')
  list() {
    return this.sources.list();
  }
}
