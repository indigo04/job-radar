import {
  ScrapeStatus,
  type Prisma,
  type JobSource,
} from '../../generated/prisma/client.js';

import { scrapeRunNotFound } from './lease-errors.js';

/** Source row held for the remainder of the current transaction. */
export interface LockedRunSource {
  readonly id: string;
  readonly name: JobSource;
  readonly isEnabled: boolean;
  readonly lastSuccessAt: Date | null;
}

/** Lock the parent source before rereading run state. Reject unknown runs. */
export async function lockSourceForRun(
  tx: Prisma.TransactionClient,
  runId: string,
): Promise<LockedRunSource> {
  const rows = await tx.$queryRaw<LockedRunSource[]>`
    SELECT
      s."id",
      s."name"::text AS "name",
      s."isEnabled",
      s."lastSuccessAt"
    FROM public.sources AS s
    INNER JOIN public.scrape_runs AS r
      ON r."sourceId" = s."id"
    WHERE r."id" = ${runId}
    FOR UPDATE OF s
  `;

  const source = rows[0];

  if (!source) {
    throw scrapeRunNotFound();
  }

  return source;
}

/** Record a terminal failure and clear ownership in the caller's transaction. */
export async function failScrapeRun(
  tx: Prisma.TransactionClient,
  runId: string,
  now: Date,
  errorMessage: string,
): Promise<void> {
  await tx.scrapeRun.update({
    where: {
      id: runId,
    },

    data: {
      status: ScrapeStatus.FAILED,
      leaseExpiresAt: null,
      finishedAt: now,
      errorMessage,
    },
  });
}
