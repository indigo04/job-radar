import { systemHealth } from './system-health.js';
import { Controller, Get, Header, Headers, Inject } from '@nestjs/common';
import { z } from 'zod';
import { OwnerAuthService } from '../auth/owner-auth.service.js';
import type { Source, ScrapeRun } from '../generated/prisma/client.js';
import { readSourceHealth } from '../openapi/owner.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  healthCode,
  historyLimit,
  sourceHealthSchema,
} from './source-health.schema.js';

type Health = z.infer<typeof sourceHealthSchema>['sources'][number];
type Row = Pick<Source, 'name' | 'lastSuccessAt'> &
  (
    | { startedAt: null }
    | (Pick<
        ScrapeRun,
        | 'startedAt'
        | 'finishedAt'
        | 'status'
        | 'trigger'
        | 'jobsNormalized'
        | 'jobsCreated'
        | 'jobsRejected'
      > & { code: string | null; httpStatus: unknown })
  );

/** A read-only snapshot, independent of Telegram configuration and delivery. */
@Controller('sources')
export class SourceHealthController {
  constructor(
    @Inject(OwnerAuthService) private readonly auth: OwnerAuthService,
    @Inject(PrismaService) private readonly db: PrismaService,
  ) {}

  /** Read only actual attempts. A fresh or already claimed source creates no run. */
  @Get('health')
  @readSourceHealth
  @Header('Cache-Control', 'private, no-store')
  async read(@Headers('cookie') cookie: string | undefined) {
    await this.auth.owner(cookie);
    // Limit inside the indexed lookup to avoid loading the entire scrape history.
    const rows = await this.db.$queryRaw<Row[]>`
      SELECT s.name, s."lastSuccessAt", recent.*
      FROM sources s
      LEFT JOIN LATERAL (
        SELECT r."startedAt", r."finishedAt", r.trigger, r.status,
               r."jobsNormalized", r."jobsCreated", r."jobsRejected",
               CASE r."errorMessage"
                 WHEN 'Lease expired before completion' THEN 'LEASE_EXPIRED'
                 WHEN 'Source disabled during execution' THEN 'SOURCE_DISABLED'
                 ELSE r.issues->0->>'code'
               END AS code,
               r.issues->0->'httpStatus' AS "httpStatus", r.id
        FROM scrape_runs r WHERE r."sourceId" = s.id
        ORDER BY r."startedAt" DESC, r.id DESC LIMIT ${historyLimit}
      ) recent ON true
      WHERE s."isEnabled"
      ORDER BY s.name, recent."startedAt" DESC, recent.id DESC`;
    const sources = new Map<string, Health>();
    for (const row of rows) {
      const source: Health = sources.get(row.name) ?? {
        name: row.name,
        lastSuccessAt: row.lastSuccessAt?.toISOString() ?? null,
        runs: [],
      };
      sources.set(row.name, source);
      if (row.startedAt === null) continue;
      const code = healthCode.safeParse(row.code).data ?? null;
      source.runs.push({
        trigger: row.trigger,
        status: row.status,
        startedAt: row.startedAt.toISOString(),
        finishedAt: row.finishedAt?.toISOString() ?? null,
        jobsNormalized: row.jobsNormalized,
        jobsCreated: row.jobsCreated,
        jobsRejected: row.jobsRejected,
        code,
        httpStatus:
          z.int().min(100).max(599).safeParse(row.httpStatus).data ?? null,
      });
    }
    return sourceHealthSchema.parse({
      sources: [...sources.values()],
      system: await systemHealth(this.db),
    });
  }
}
