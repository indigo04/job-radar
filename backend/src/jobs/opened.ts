import { z } from 'zod';
import type { Prisma } from '../generated/prisma/client.js';

export const openedInput = z.strictObject({
  jobId: z.uuid(),
  publishedAt: z.iso.datetime().nullable(),
});

/** Query only the current page. Bearer-key readers never receive owner activity. */
export async function withOpened<T extends { id: string }>(
  tx: Prisma.TransactionClient,
  ownerId: string | undefined,
  postings: T[],
) {
  if (!ownerId || !postings.length) return postings;
  const rows = await tx.openedPublication.findMany({
    where: { userId: ownerId, jobId: { in: postings.map((p) => p.id) } },
    select: { jobId: true },
  });
  const opened = new Set(rows.map((r) => r.jobId));
  return postings.map((p) => ({ ...p, opened: opened.has(p.id) }));
}
