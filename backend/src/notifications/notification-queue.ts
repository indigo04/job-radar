import { allowsDevelopmentRole } from '../matching/development-role.js';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import type { Prisma } from '../generated/prisma/client.js';

/** A channel always has exactly one server-configured owner destination. */
export type Destination =
  | { channel: 'EMAIL'; recipient: string; from: string; key: string }
  | { channel: 'TELEGRAM'; recipient: string; token: string };

const assessment = z.object({
  exclusionReason: z.null().optional(),
  criteria: z.object({
    role: z.object({ assessed: z.boolean(), points: z.number() }),
    work: z.object({ points: z.number() }),
  }),
  skills: z.array(z.object({ skill: z.string(), matched: z.boolean() })),
});
const commonTools = new Set(['git', 'github', 'ci/cd', 'chatgpt', 'codex']);

/** Neutral points alone can reach 50. Look for a matching discipline or a specific technology. */
export function hasMatchEvidence(details: Prisma.JsonValue) {
  const match = assessment.safeParse(details);
  if (!match.success) return false;
  const { criteria, skills } = match.data;
  if (criteria.work.points === 0) return false;
  return (
    (criteria.role.assessed && criteria.role.points > 0) ||
    skills.some((tag) => tag.matched && !commonTools.has(tag.skill))
  );
}

const email = z.email();
const chat = z.string().regex(/^[1-9]\d{0,15}$/u);
const botToken = z.string().regex(/^\d+:[a-zA-Z0-9_-]+$/u);

/** Read the two optional channels without putting configuration values in errors. */
function destinations(config: ConfigService) {
  const targets: Destination[] = [];
  const recipient = config.get<string>('NOTIFICATION_EMAIL');
  const from = config.get<string>('RESEND_FROM');
  const key = config.get<string>('RESEND_API_KEY');
  if (recipient || from || key) {
    if (
      !recipient ||
      !from ||
      !key?.trim() ||
      !email.safeParse(recipient).success ||
      !email.safeParse(from).success
    )
      throw new Error('Invalid email notification configuration');
    targets.push({ channel: 'EMAIL', recipient, from, key });
  }
  const chatId = config.get<string>('TELEGRAM_CHAT_ID');
  const token = config.get<string>('TELEGRAM_BOT_TOKEN');
  if (chatId || token) {
    if (
      !chatId ||
      !token ||
      !chat.safeParse(chatId).success ||
      !botToken.safeParse(token).success
    )
      throw new Error('Invalid private Telegram notification configuration');
    targets.push({ channel: 'TELEGRAM', recipient: chatId, token });
  }
  if (!targets.length)
    throw new Error('Configure at least one notification channel');
  return targets;
}

/** Freeze the content once so retries use exactly the same message and original URL. */
function message(
  job: {
    title: string;
    company: string;
    matchScore: number | null;
    location: string | null;
    workFormat: string;
    url: string;
  },
  source: string,
  dashboard: string,
) {
  const heading = job.title + ' — ' + job.company;
  const subject =
    '[JobRadar] ' +
    Array.from(heading.replace(/\s+/gu, ' ')).slice(0, 180).join('');
  const text = [
    heading,
    source + ' · ' + job.matchScore + '/100',
    job.workFormat,
    job.location,
    'JobRadar: ' + dashboard,
    job.url,
  ]
    .filter(Boolean)
    .join('\n');
  return { subject, body: text };
}

/** Persist deliveries in the same transaction as newly discovered, scored vacancies. */
@Injectable()
export class NotificationQueue {
  readonly targets: Destination[] = [];
  readonly minimum: number = 50;
  private readonly frontend: string;

  constructor(@Inject(ConfigService) config: ConfigService) {
    this.frontend =
      config.get<string>('FRONTEND_URL') ?? 'http://localhost:3000';
    const enabled = config.get<string>('NOTIFICATIONS_ENABLED');
    if (!enabled || enabled === 'false') return;
    if (enabled !== 'true')
      throw new Error('NOTIFICATIONS_ENABLED must be true or false');
    if (!z.url({ protocol: /^https?$/u }).safeParse(this.frontend).success)
      throw new Error('Invalid FRONTEND_URL');
    const minimum = config.get<string>('NOTIFICATION_MIN_SCORE') ?? '50';
    if (!/^(?:100|[1-9]?\d)$/u.test(minimum))
      throw new Error(
        'NOTIFICATION_MIN_SCORE must be an integer from 0 to 100',
      );
    if (
      !config.get<string>('MATCHING_PROFILE_PATH') &&
      !config.get<string>('MATCHING_PROFILE_JSON')
    )
      throw new Error(
        'Notifications require MATCHING_PROFILE_PATH or MATCHING_PROFILE_JSON',
      );
    this.minimum = Number(minimum);
    this.targets = destinations(config);
  }

  /** Evaluate inserts and confirmed date advances against the source's previous success. */
  async enqueue(
    tx: Prisma.TransactionClient,
    source: { id: string; name: string; lastSuccessAt?: Date | null },
    publications: readonly string[],
    observedAt: Date,
  ) {
    if (!this.targets.length || !publications.length) return;
    // Include one overlapping collection window for delayed indexing. Limit catch-up
    // after outages to two hourly feed checks. Neither window delays a live alert.
    const minute = 60_000;
    const now = observedAt.getTime();
    const since = Math.max(
      now - 120 * minute,
      (source.lastSuccessAt?.getTime() ?? 0) - 20 * minute,
    );
    const jobs = await tx.job.findMany({
      where: {
        sourceId: source.id,
        externalId: { in: [...publications] },
        OR: [
          { publishedAt: null },
          {
            publishedAt: {
              gte: new Date(since),
              lte: new Date(now + 5 * minute),
            },
          },
        ],
        isActive: true,
        matchScore: { gte: this.minimum },
      },
      select: {
        id: true,
        publishedAt: true,
        title: true,
        company: true,
        matchScore: true,
        matchDetails: true,
        location: true,
        workFormat: true,
        url: true,
      },
    });
    const eligible = jobs.filter(
      (job) =>
        allowsDevelopmentRole(job.title) && hasMatchEvidence(job.matchDetails),
    );
    if (!eligible.length) return;
    const data = eligible.flatMap((job) => {
      const snapshot = message(
        job,
        source.name,
        new URL('/jobs/' + job.id, this.frontend).href,
      );
      return this.targets.map(({ channel, recipient }) => ({
        jobId: job.id,
        publicationKey: job.publishedAt?.toISOString() ?? 'initial',
        channel,
        recipient,
        ...snapshot,
      }));
    });
    await tx.notification.createMany({ data, skipDuplicates: true });
  }
}
