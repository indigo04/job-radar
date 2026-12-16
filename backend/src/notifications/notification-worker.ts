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
const CLAIM_MS = 60_000;
// Leave a safety margin before the provider's 24-hour idempotency window closes.
const EMAIL_RETRY_WINDOW_MS = 23 * 60 * 60_000;

/** Claim committed rows independently for each channel. Network calls run outside transactions. */
@Injectable()
export class NotificationWorker implements OnModuleDestroy {
  private readonly log = new Logger(NotificationWorker.name);
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;
  private readonly pausedUntil = new Map<Destination, number>();

  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(NotificationQueue) private readonly queue: NotificationQueue,
  ) {}

  /** Only the HTTP server starts polling. Tests and command-line contexts stay offline. */
  start() {
    if (!this.queue.targets.length || this.timer) return;
    this.timer = setInterval(() => {
      if (this.running) return;
      this.running = this.poll().finally(() => {
        this.running = undefined;
      });
    }, 1500);
  }

  /** Stop claiming new deliveries and wait for any bounded provider call to finish. */
  async onModuleDestroy() {
    clearInterval(this.timer);
    await this.running;
  }

  /** One unavailable channel or database failure must not interrupt the next poll. */
  async poll() {
    await Promise.all(
      this.queue.targets.map(async (target) => {
        try {
          await this.processOne(target);
        } catch {
          this.log.error(
            target.channel + ' notification queue operation failed',
          );
        }
      }),
    );
  }

  /** Fence updates with the attempt number so a late worker cannot overwrite a later attempt. */
  private async processOne(target: Destination) {
    const now = new Date();
    if ((this.pausedUntil.get(target) ?? 0) > now.getTime()) return;
    const table = this.db.notification;
    const row = await table.findFirst({
      where: {
        channel: target.channel,
        recipient: target.recipient,
        status: { in: ['PENDING', 'PROCESSING'] },
        availableAt: { lte: now },
      },
      orderBy: [{ availableAt: 'asc' }, { id: 'asc' }],
      include: {
        job: {
          select: { isActive: true, matchScore: true, matchDetails: true },
        },
      },
    });
    if (!row) return;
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
    const eligible =
      row.job.isActive &&
      row.job.matchScore !== null &&
      row.job.matchScore >= this.queue.minimum &&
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
            : 'Vacancy no longer eligible',
        },
      });
      return;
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
    if (!claim.count) return;

    const result = await deliver(target, row);
    const fence = { id: row.id, status: 'PROCESSING' as const, attempts };
    if (result.kind === 'sent') {
      await table.updateMany({
        where: fence,
        data: { status: 'SENT', sentAt: new Date(), errorMessage: null },
      });
      return;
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
  }
}
