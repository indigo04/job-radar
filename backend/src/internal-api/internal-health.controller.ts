import { internal, health } from '../openapi/ingestion.js';
import { Controller, Get, UseGuards } from '@nestjs/common';

import { InternalApiKeyGuard } from './guards/internal-api-key.guard.js';

/** Provide an authenticated reachability check for internal clients. */
@internal
@Controller('internal/health')
@UseGuards(InternalApiKeyGuard)
export class InternalHealthController {
  /** Confirm that routing and bearer authentication succeeded. */
  @Get()
  @health
  getHealth() {
    return {
      status: 'ok',
    };
  }
}
