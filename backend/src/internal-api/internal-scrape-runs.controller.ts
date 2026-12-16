import {
  internal,
  acquire,
  heartbeat,
  complete,
} from '../openapi/ingestion.js';
import {
  Body,
  Controller,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';

import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';

import { InternalApiKeyGuard } from './guards/internal-api-key.guard.js';

import { ScrapeRunLeaseService } from './lease/scrape-run-lease.service.js';

import { TransactionalIngestionService } from './ingestion/transactional-ingestion.service.js';

import {
  acquireScrapeRunSchema,
  heartbeatScrapeRunSchema,
  completeScrapeRunSchema,
  scrapeRunIdSchema,
  type AcquireScrapeRunInput,
  type HeartbeatScrapeRunInput,
  type CompleteScrapeRunInput,
} from './schemas/scrape-run.schema.js';

/** Validate protected lease requests before delegating to transactional services. */
@internal
@Controller('internal/scrape-runs')
@UseGuards(InternalApiKeyGuard)
export class InternalScrapeRunsController {
  constructor(
    private readonly leaseService: ScrapeRunLeaseService,

    private readonly ingestionService: TransactionalIngestionService,
  ) {}

  /** Request exclusive execution for a source using a client-generated request ID. */
  @Post('acquire')
  @acquire
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  acquire(
    @Body(new ZodValidationPipe(acquireScrapeRunSchema))
    input: AcquireScrapeRunInput,
  ) {
    return this.leaseService.acquire(input);
  }

  /** Renew the identified run with the token presented by its owner. */
  @Post(':id/heartbeat')
  @heartbeat
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  heartbeat(
    @Param('id', new ZodValidationPipe(scrapeRunIdSchema))
    runId: string,

    @Body(new ZodValidationPipe(heartbeatScrapeRunSchema))
    input: HeartbeatScrapeRunInput,
  ) {
    return this.leaseService.heartbeat(runId, input);
  }

  /** Submit a validated terminal result for a specific run. */
  @Post(':id/complete')
  @complete
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  complete(
    @Param('id', new ZodValidationPipe(scrapeRunIdSchema))
    runId: string,

    @Body(new ZodValidationPipe(completeScrapeRunSchema))
    input: CompleteScrapeRunInput,
  ) {
    return this.ingestionService.complete(runId, input);
  }
}
