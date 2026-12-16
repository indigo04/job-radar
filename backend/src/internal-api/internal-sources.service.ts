import { Inject, Injectable } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service.js';

/** Read the fields clients need to select sources and detect stale data. */
@Injectable()
export class InternalSourcesService {
  constructor(
    @Inject(PrismaService)
    private readonly prisma: Pick<PrismaService, 'source'>,
  ) {}

  /** Sort by source name and serialize observed timestamps as ISO strings or null. */
  async list() {
    const sources = await this.prisma.source.findMany({
      select: {
        name: true,
        baseUrl: true,
        isEnabled: true,
        lastAttemptAt: true,
        lastSuccessAt: true,
      },

      orderBy: {
        name: 'asc',
      },
    });

    return {
      sources: sources.map((source) => ({
        name: source.name,

        baseUrl: source.baseUrl,

        isEnabled: source.isEnabled,

        lastAttemptAt: source.lastAttemptAt?.toISOString() ?? null,

        lastSuccessAt: source.lastSuccessAt?.toISOString() ?? null,
      })),
    };
  }
}
