import { allowsDevelopmentRole } from '../matching/development-role.js';
import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  hasMatchEvidence,
  NotificationQueue,
  type Destination,
} from './notification-queue.js';
import { deliver } from './delivery.js';

const ATTEMPT_LIMIT = 3;
const DELIVERY_INTERVAL_MS = 1500;
const DATABASE_RETRY_MS = 60_000;
const CLAIM_MS = 60_000;
// Leave a safety margin before the provider's 24-hour idempotency window closes.
const EMAIL_RETRY_WINDOW_MS = 23 * 60 * 60_000;

/** Claim committed rows independently for each channel. Network calls run outside transactions. */
@Injectable()
export class NotificationWorker implements OnModuleDestroy {
  private readonly log = new Logger(NotificationWorker.name);
  private active = false;
  private nextCheck = Infinity;
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;
  private readonly pausedUntil = new Map<Destination, number>();

  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(NotificationQueue) private readonly queue: NotificationQueue,
  ) {}

  /** Recover outstanding deliveries on HTTP startup. Command-line contexts stay offline. */
  start() {
    if (this.active || !this.queue.targets.length) return;
    this.active = true;
    this.wake();
  }

  /** Coalesce post-commit signals, including those received during an in-flight read. */
  wake() {
    this.schedule(Date.now() + DELIVERY_INTERVAL_MS);
  }

  /** Infinity means that no channel has work. Keep no timer or database poll in that state. */
  private schedule(at: number) {
    if (!this.active || at >= this.nextCheck) return;
    this.nextCheck = at;
    if (this.running) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(
      () => {
        this.nextCheck = Infinity;
        this.running = this.poll().then((next) => {
          this.running = undefined;
          const earliest = Math.min(next, this.nextCheck);
          this.nextCheck = Infinity;
          this.schedule(earliest);
        });
      },
      Math.max(0, at - Date.now()),
    );
  }

  /** Stop claiming new deliveries and wait for any bounded provider call to finish. */
  async onModuleDestroy() {
    this.active = false;
    clearTimeout(this.timer);
    await this.running;
  }

  /** Return the earliest channel deadline, with a slower recovery check after a database error. */
  async poll(): Promise<number> {
    const deadlines = await Promise.all(
      this.queue.targets.map(async (target) => {
        try {
          return await this.processOne(target);
        } catch {
          this.log.error(
            target.channel + ' notification queue operation failed',
          );
          return Date.now() + DATABASE_RETRY_MS;
        }
      }),
    );
    return Math.min(...deadlines);
  }

  /** Read only the first outstanding row, so future retries need no intermediate database polls. */
  private async processOne(target: Destination): Promise<number> {
    const now = new Date();
    const resume = this.pausedUntil.get(target) ?? 0;
    if (resume > now.getTime()) return resume;
    const table = this.db.notification;
    const row = await table.findFirst({
      where: {
        channel: target.channel,
        recipient: target.recipient,
        status: { in: ['PENDING', 'PROCESSING'] },
      },
      orderBy: [{ availableAt: 'asc' }, { id: 'asc' }],
      include: {
        currentMonitor: { select: { id: true } },
        sourceRun: {
          select: {
            status: true,
            finishedAt: true,
            source: { select: { isEnabled: true, failureSince: true } },
          },
        },
        job: {
          select: {
            title: true,
            isActive: true,
            matchScore: true,
            matchDetails: true,
          },
        },
      },
    });
    if (!row) return Infinity;
    if (row.availableAt > now) return row.availableAt.getTime();
    const next = now.getTime() + DELIVERY_INTERVAL_MS;
    const where = {
      id: row.id,
      status: row.status,
      attempts: row.attempts,
      availableAt: row.availableAt,
    };
    const expiredEmail =
      target.channel === 'EMAIL' &&
      row.attempts > 0 &&
      now.getTime() - row.createdAt.getTime() >= EMAIL_RETRY_WINDOW_MS;
    const unknownTelegram =
      target.channel === 'TELEGRAM' && row.status === 'PROCESSING';
    // A delayed retry must not announce a resolved outage or a superseded recovery.
    const run = row.sourceRun;
    const eligible = row.isMonitor
      ? target.channel === 'TELEGRAM' && row.currentMonitor !== null
      : run
        ? target.channel === 'TELEGRAM' &&
          run.source.isEnabled &&
          (run.status === 'SUCCESS'
            ? run.source.failureSince === null
            : run.source.failureSince !== null &&
              Number(run.finishedAt) >= Number(run.source.failureSince))
        : row.job !== null &&
          row.job.isActive &&
          row.job.matchScore !== null &&
          row.job.matchScore >= this.queue.minimum &&
          allowsDevelopmentRole(row.job.title) &&
          hasMatchEvidence(row.job.matchDetails);
    if (
      !eligible ||
      expiredEmail ||
      unknownTelegram ||
      row.attempts >= ATTEMPT_LIMIT
    ) {
      await table.updateMany({
        where,
        data: {
          status: 'FAILED',
          errorMessage: eligible
            ? 'Delivery unconfirmed; review required'
            : row.isMonitor
              ? 'Scraper status changed'
              : run
                ? 'Source status changed'
                : 'Vacancy no longer eligible',
        },
      });
      return next;
    }
    const attempts = row.attempts + 1;
    const claim = await table.updateMany({
      where,
      data: {
        status: 'PROCESSING',
        attempts,
        availableAt: new Date(now.getTime() + CLAIM_MS),
      },
    });
    if (!claim.count) return next;

    const result = await deliver(target, row);
    const fence = { id: row.id, status: 'PROCESSING' as const, attempts };
    if (result.kind === 'sent') {
      await table.updateMany({
        where: fence,
        data: { status: 'SENT', sentAt: new Date(), errorMessage: null },
      });
      return next;
    }
    const retry = result.kind === 'retry' && attempts < ATTEMPT_LIMIT;
    const delay = result.kind === 'retry' ? result.delay : 0;
    const availableAt = new Date(
      Date.now() + Math.max(delay, attempts * 30_000),
    );
    if (delay) this.pausedUntil.set(target, availableAt.getTime());
    await table.updateMany({
      where: fence,
      data: {
        status: retry ? 'PENDING' : 'FAILED',
        availableAt,
        errorMessage: result.reason,
      },
    });
    if (!retry)
      this.log.warn(target.channel + ' delivery failed: ' + result.reason);
    return next;
  }
}
