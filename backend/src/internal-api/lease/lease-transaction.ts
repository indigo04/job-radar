import { ScrapeStatus, type Prisma } from '../../generated/prisma/client.js';

import type { NotificationQueue } from '../../notifications/notification-queue.js';
import {
  recordSourceCheck,
  type SourceState,
} from '../../notifications/source-alerts.js';
import { scrapeRunNotFound } from './lease-errors.js';

/** Source row held for the remainder of the current transaction. */
export type LockedRunSource = Readonly<SourceState>;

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
      s."failureCount", s."failureSince", s."lastSuccessAt"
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

/** All three lease paths finalize an expired owner under the same source lock. */
export async function expireScrapeRun(
  tx: Prisma.TransactionClient,
  source: LockedRunSource,
  runId: string,
  now: Date,
  queue: Pick<NotificationQueue, 'targets'>,
): Promise<boolean> {
  await failScrapeRun(tx, runId, now, 'Lease expired before completion');
  return recordSourceCheck(
    tx,
    source,
    runId,
    now,
    { status: 'EXPIRED' },
    queue,
  );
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
