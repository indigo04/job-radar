import {
  Body,
  Controller,
  Header,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  internal,
  duePublications,
  reportPublications,
} from '../openapi/ingestion.js';
import { InternalApiKeyGuard } from './guards/internal-api-key.guard.js';
import {
  publicationRequest,
  publicationReport,
  type PublicationSource,
  type PublicationReport,
} from './schemas/publication-check.schema.js';

const hour = 3_600_000;

/** Missing from a rolling feed only means a page is due for inspection. */
function dueWhere(source: PublicationSource, now: number) {
  return {
    source: { name: source, isEnabled: true },
    isActive: true,
    lastSeenAt: { lte: new Date(now - 6 * hour) },
    OR: [
      { statusCheckedAt: null },
      { statusCheckedAt: { lte: new Date(now - 24 * hour) } },
    ],
  };
}

/** Keep page checks outside the scrape lease and its replayable receipt. */
@internal
@Controller('internal/publications')
@UseGuards(InternalApiKeyGuard)
export class PublicationChecksController {
  constructor(private readonly db: PrismaService) {}

  /** Rotate the oldest checks first, preferring unvisited pages. */
  @Post('due')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @duePublications
  async due(
    @Body(new ZodValidationPipe(publicationRequest))
    input: {
      source: PublicationSource;
    },
  ) {
    const targets = await this.db.job.findMany({
      where: dueWhere(input.source, Date.now()),
      orderBy: [
        { statusCheckedAt: { sort: 'asc', nulls: 'first' } },
        { lastSeenAt: 'asc' },
        { id: 'asc' },
      ],
      take: 3,
      select: {
        id: true,
        externalId: true,
        title: true,
        url: true,
        lastSeenAt: true,
        statusCheckedAt: true,
      },
    });
    return { targets };
  }

  /** Serialize with feed ingestion. Ignore stale snapshots and replayed reports. */
  @Post('report')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @reportPublications
  report(
    @Body(new ZodValidationPipe(publicationReport)) input: PublicationReport,
  ) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM public.sources WHERE name::text = ${input.source} FOR UPDATE`;
      const now = new Date();
      let applied = 0;
      for (const { result, ...snapshot } of input.checks) {
        const write = await tx.job.updateMany({
          where: { ...snapshot, AND: [dueWhere(input.source, +now)] },
          data: {
            statusCheckedAt: now,
            statusCheckResult: result,
            ...(result === 'CLOSED' ? { isActive: false } : {}),
          },
        });
        // The conditional write and its history entry commit together, even on retries.
        if (write.count && result === 'CLOSED') {
          await tx.publicationEvent.create({
            data: { jobId: snapshot.id, kind: 'CLOSED', observedAt: now },
          });
        }
        applied += write.count;
      }
      return { applied };
    });
  }
}
