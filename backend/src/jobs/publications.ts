import { Prisma } from '../generated/prisma/client.js';

/** Apply the same visibility boundary to representatives, aliases and application links. */
export const visible: Prisma.JobWhereInput = {
  isActive: true,
  matchDetails: { path: ['exclusionReason'], equals: Prisma.AnyNull },
};

/** Inactive records without a confirmed check, and excluded occupations, stay private. */
export const archived: Prisma.JobWhereInput = {
  ...visible,
  isActive: false,
  statusCheckResult: 'CLOSED',
  statusCheckedAt: { not: null },
};
export const readable: Prisma.JobWhereInput = { OR: [visible, archived] };

const index = {
  isActive: true,
  statusCheckedAt: true,
  id: true,
  company: true,
  title: true,
  matchScore: true,
  url: true,
  source: { select: { name: true } },
  firstSeenAt: true,
  publishedAt: true,
} as const;
export type Posting = Prisma.JobGetPayload<{ select: typeof index }>;

/** Retain meaningful symbols in C++, C# and version numbers. */
function words(value: string) {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#]+/gu, ' ')
    .trim();
}

/** Company and role must agree before comparing any descriptions. */
function identity(row: Posting) {
  const title = words(row.title)
    .replace(/\b(front|back) end\b/gu, '$1end')
    .replace(/\bfull stack\b/gu, 'fullstack');
  const employer = words(row.company);
  if (
    !employer ||
    !title ||
    /^(?:anonymous|confidential|unknown|nda|анонімно)$/u.test(employer)
  )
    return row.id;
  return employer + '\n' + title;
}

/** Compare ordered word triples so identical boilerplate alone rarely joins two roles. */
function signature(description: string) {
  const text = words(description);
  const tokens = text.split(' ');
  const phrases = new Set<string>();
  for (let i = 2; i < tokens.length; i++)
    phrases.add(tokens.slice(i - 2, i + 1).join(' '));
  return { text, phrases };
}

type Signature = ReturnType<typeof signature>;

/** Short descriptions require an exact normalized match. Longer texts allow small site-specific edits. */
function same(a: Signature, b: Signature) {
  if (a.text === b.text) return a.text.length > 0;
  if (Math.min(a.phrases.size, b.phrases.size) < 50) return false;
  let overlap = 0;
  for (const phrase of a.phrases) if (b.phrases.has(phrase)) overlap++;
  return overlap >= 0.92 * Math.max(a.phrases.size, b.phrases.size);
}

/** Preserve all source IDs. Never use edits, rescoring or lastSeenAt as new publication events. */
function describe(members: Posting[]) {
  const activityAt =
    members.length === 1
      ? null
      : new Date(
          Math.max(
            ...members.map((row) =>
              Math.max(row.firstSeenAt.getTime(), Number(row.publishedAt)),
            ),
          ),
        );
  const publications = members.map(
    ({ id, source, url, publishedAt, firstSeenAt }) => ({
      id,
      name: source.name,
      url,
      publishedAt,
      firstSeenAt,
    }),
  );
  return { members, activityAt, publications };
}

/**
 * Read a lightweight index in one repeatable snapshot. Fetch text only where a
 * title and employer collide. Oldest-first anchors prevent chains of weak matches.
 */
export async function publicationGroups(
  tx: Prisma.TransactionClient,
  scope: Prisma.JobWhereInput,
  detailId?: string,
) {
  const rows = await tx.job.findMany({
    where: scope,
    select: index,
    orderBy: [
      { firstSeenAt: 'asc' },
      { publishedAt: { sort: 'asc', nulls: 'first' } },
      { id: 'asc' },
    ],
  });
  const buckets = new Map<string, Posting[]>();
  for (const row of rows) {
    const key = identity(row);
    const bucket = buckets.get(key);
    if (bucket) bucket.push(row);
    else buckets.set(key, [row]);
  }
  const candidates = [...buckets.values()].filter(
    (bucket) => !detailId || bucket.some((row) => row.id === detailId),
  );
  const ids = candidates
    .filter((bucket) => bucket.length > 1)
    .flatMap((bucket) => bucket.map((row) => row.id));
  const signatures = new Map<string, Signature>();
  if (ids.length) {
    const descriptions = await tx.job.findMany({
      where: { id: { in: ids } },
      select: { id: true, description: true },
    });
    for (const row of descriptions)
      signatures.set(row.id, signature(row.description));
  }
  const groups: Posting[][] = [];
  for (const bucket of candidates) {
    if (bucket.length === 1) {
      groups.push(bucket);
      continue;
    }
    const anchors: { signature: Signature; members: Posting[] }[] = [];
    for (const row of bucket) {
      const content = signatures.get(row.id)!;
      const match = anchors.find((anchor) => same(anchor.signature, content));
      if (match) match.members.push(row);
      else anchors.push({ signature: content, members: [row] });
    }
    for (const anchor of anchors) groups.push(anchor.members.reverse());
  }
  return groups.map(describe);
}

type Group = Awaited<ReturnType<typeof publicationGroups>>[number];

/** One matching posting must satisfy the entire filter. Other active links stay available. */
export function ranked(
  groups: Group[],
  matches: Set<string> | undefined,
  sort: 'score' | 'newest',
  archive: boolean,
) {
  const results = groups.flatMap((group) => {
    // The newest confirmed closure represents an archived group, even after a late check.
    if (archive)
      group.members.sort(
        (a, b) => Number(b.statusCheckedAt) - Number(a.statusCheckedAt),
      );
    const row = group.members.find(
      (member) => !matches || matches.has(member.id),
    );
    if (!row) return [];
    return [
      {
        row,
        activityAt: group.activityAt,
        publications: group.publications,
        closedAt: archive ? row.statusCheckedAt : null,
        date: archive
          ? row.statusCheckedAt!
          : (group.activityAt ?? row.publishedAt ?? row.firstSeenAt),
      },
    ];
  });
  return results.sort(
    (a, b) =>
      (sort === 'score'
        ? (b.row.matchScore ?? -1) - (a.row.matchScore ?? -1)
        : 0) ||
      b.date.getTime() - a.date.getTime() ||
      b.row.firstSeenAt.getTime() - a.row.firstSeenAt.getTime() ||
      a.row.id.localeCompare(b.row.id),
  );
}
