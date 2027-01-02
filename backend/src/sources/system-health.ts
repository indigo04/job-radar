import { z } from 'zod';
import type { PrismaService } from '../prisma/prisma.service.js';

export const systemSchema = z.strictObject({
  measuredAt: z.iso.datetime(),
  lastAutomaticAt: z.iso.datetime().nullable(),
  databaseBytes: z.int().nonnegative(),
  databaseMs: z.int().nonnegative(),
  memoryBytes: z.int().nonnegative(),
  uptimeSeconds: z.int().nonnegative(),
});

/** Snapshot local process usage and PostgreSQL once per private dashboard read.
 * A failed collection with a committed result still proves the runner is alive.
 */
export async function systemHealth(db: PrismaService) {
  const start = performance.now();
  const [row] = await db.$queryRaw<
    { bytes: bigint; last: Date | null; measured: Date }[]
  >`
    SELECT pg_database_size(current_database()) AS bytes, now() AS measured,
      (SELECT max("finishedAt") FROM scrape_runs
       WHERE trigger IN ('LOCAL', 'GITHUB_ACTIONS') AND "completionHash" IS NOT NULL) AS last
  `;
  return {
    measuredAt: row.measured.toISOString(),
    lastAutomaticAt: row.last?.toISOString() ?? null,
    databaseBytes: Number(row.bytes),
    databaseMs: Math.round(performance.now() - start),
    memoryBytes: process.memoryUsage.rss(),
    uptimeSeconds: Math.floor(process.uptime()),
  };
}
