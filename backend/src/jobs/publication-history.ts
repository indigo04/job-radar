import type { Prisma } from '../generated/prisma/client.js';
import type { Posting } from './publications.js';

/** Include separate IDs and observed transitions without inferring dates from score updates. */
export async function publicationHistory(
  tx: Prisma.TransactionClient,
  members: Posting[],
) {
  const postings = new Map(members.map((item) => [item.id, item]));
  const events = await tx.publicationEvent.findMany({
    where: { jobId: { in: [...postings.keys()] } },
    select: {
      jobId: true,
      kind: true,
      observedAt: true,
      previousPublishedAt: true,
      publishedAt: true,
    },
    orderBy: [{ observedAt: 'desc' }, { id: 'desc' }],
  });
  const discoveries = members.map((row) => ({
    jobId: row.id,
    name: row.source.name,
    kind: 'FIRST_SEEN' as const,
    observedAt: row.firstSeenAt,
    previousPublishedAt: null,
    publishedAt: null,
  }));
  return [
    ...events.map((event) => ({
      ...event,
      name: postings.get(event.jobId)!.source.name,
    })),
    ...discoveries,
  ].sort((a, b) => +b.observedAt - +a.observedAt);
}
