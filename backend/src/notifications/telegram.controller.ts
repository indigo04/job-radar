import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
  Headers,
  Inject,
  Put,
} from '@nestjs/common';
import { OwnerAuthService } from '../auth/owner-auth.service.js';
import { profile, readTelegram, retryTelegram } from '../openapi/owner.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationQueue } from './notification-queue.js';
import { NotificationWorker } from './notification-worker.js';
import { retryTelegramSchema } from './telegram.schema.js';

/** The signed-in owner may review only the configured private Telegram destination. */
@profile
@Controller('profile/telegram')
export class TelegramController {
  constructor(
    @Inject(OwnerAuthService) private readonly auth: OwnerAuthService,
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(NotificationQueue) private readonly queue: NotificationQueue,
    @Inject(NotificationWorker) private readonly worker: NotificationWorker,
  ) {}
  private destination() {
    const target = this.queue.targets.find((t) => t.channel === 'TELEGRAM');
    if (!target) throw new ConflictException('Telegram is disabled');
    // The profile activity feed and its manual resend action are vacancy-only.
    return {
      channel: 'TELEGRAM' as const,
      recipient: target.recipient,
      sourceRunId: null,
      isMonitor: false,
    };
  }
  /** Omit raw transport data and historical addresses from the private activity view. */
  @Get()
  @readTelegram
  @Header('Cache-Control', 'private, no-store')
  async list(@Headers('cookie') cookie: string | undefined) {
    await this.auth.owner(cookie);
    const rows = await this.db.notification.findMany({
      where: this.destination(),
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: 20,
      select: {
        id: true,
        job: { select: { title: true, company: true } },
        attempts: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        errorMessage: true,
        manualRetryAt: true,
      },
    });
    return rows.map((r) => ({
      id: r.id,
      ...r.job,
      attempts: r.attempts,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      reason: r.errorMessage,
      retried: r.manualRetryAt !== null,
    }));
  }
  /** Compare and swap a single failed delivery. Eligibility is checked again by the worker. */
  @Put()
  @retryTelegram
  @Header('Cache-Control', 'private, no-store')
  async retry(
    @Headers('cookie') cookie: string | undefined,
    @Headers('origin') origin: string | undefined,
    @Body() body: unknown,
  ) {
    await this.auth.owner(cookie);
    this.auth.checkOrigin(origin);
    const input = retryTelegramSchema.safeParse(body);
    if (!input.success)
      throw new BadRequestException('Confirm a missing Telegram delivery');
    const now = new Date();
    const result = await this.db.notification.updateMany({
      where: {
        ...this.destination(),
        id: input.data.id,
        updatedAt: new Date(input.data.updatedAt),
        manualRetryAt: null,
        status: 'FAILED',
        body: { not: null },
      },
      data: {
        manualRetryAt: now,
        availableAt: now,
        status: 'PENDING',
        attempts: 0,
        errorMessage: null,
      },
    });
    if (!result.count)
      throw new ConflictException('Delivery changed or already retried');
    this.worker.wake();
    return { queued: true };
  }
}
