import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
} from '@nestjs/common';
import type {
  Prisma,
  ScraperMonitor,
  ScrapeTrigger,
} from '../generated/prisma/client.js';
import { readDatabaseTime } from '../internal-api/lease/database-time.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationQueue } from './notification-queue.js';
import { NotificationWorker } from './notification-worker.js';

const minute = 60_000;
const silence = 60 * minute;
const clock = new Intl.DateTimeFormat('uk-UA', {
  timeZone: 'Europe/Kyiv',
  dateStyle: 'short',
  timeStyle: 'short',
});

/** Both timer checks and committed results take this lock before deciding a transition. */
async function lock(tx: Prisma.TransactionClient) {
  const [state] = await tx.$queryRaw<ScraperMonitor[]>`
    SELECT * FROM public.scraper_monitor WHERE id = 1 FOR UPDATE
  `;
  return state;
}

/** Rotate the current event so that delayed retries cannot describe an obsolete state. */
async function transition(
  tx: Prisma.TransactionClient,
  recipient: string,
  previous: Date,
  now: Date,
  runner?: ScrapeTrigger,
) {
  const offline = !runner;
  const subject = offline
    ? '🔴 JobRadar — немає результатів автоматичного збору'
    : '✅ JobRadar — автоматичний збір відновлено';
  const minutes = Math.floor((now.getTime() - previous.getTime()) / minute);
  const body = [
    subject,
    'Пауза між результатами: ' + minutes + ' хв',
    'Останній результат до паузи: ' + clock.format(previous) + ' (Київ)',
    offline
      ? 'Перевір запуски на MacBook, GitHub Actions і доступність API.'
      : 'Новий результат: ' +
        clock.format(now) +
        ' (Київ) · ' +
        (runner === 'LOCAL' ? 'MacBook' : 'GitHub Actions'),
  ].join('\n');
  const event = await tx.notification.create({
    data: { isMonitor: true, channel: 'TELEGRAM', recipient, subject, body },
    select: { id: true },
  });
  await tx.scraperMonitor.update({
    where: { id: 1 },
    data: {
      offline,
      eventId: event.id,
      lastResultAt: offline ? previous : now,
    },
  });
}

/** A real result proves runner activity even if the source itself failed. */
export async function recordAutomaticResult(
  tx: Prisma.TransactionClient,
  queue: Pick<NotificationQueue, 'targets'>,
  trigger: ScrapeTrigger,
  finishedAt: Date,
) {
  const chat = queue.targets.find((t) => t.channel === 'TELEGRAM');
  if (!chat || trigger === 'MANUAL') return false;
  const state = await lock(tx);
  // Different sources can finish and acquire the monitor lock out of order.
  if (state.lastResultAt && finishedAt <= state.lastResultAt) return false;
  if (state.offline && state.lastResultAt) {
    await transition(
      tx,
      chat.recipient,
      state.lastResultAt,
      finishedAt,
      trigger,
    );
    return true;
  }
  await tx.scraperMonitor.update({
    where: { id: 1 },
    data: { lastResultAt: finishedAt },
  });
  return false;
}

/** Check on HTTP startup and at the next possible deadline, independently of either scraper. */
@Injectable()
export class ScraperWatchdog implements OnModuleDestroy {
  private readonly log = new Logger(ScraperWatchdog.name);
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;
  private active = false;

  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(NotificationQueue) private readonly queue: NotificationQueue,
    @Inject(NotificationWorker) private readonly worker: NotificationWorker,
  ) {}

  /** Only HTTP bootstrap starts the clock. CLI and diagnostic contexts remain idle. */
  start() {
    if (
      this.active ||
      !this.queue.targets.some((t) => t.channel === 'TELEGRAM')
    )
      return;
    this.active = true;
    this.schedule(0);
  }

  /** Do not let a slow database check overlap the next one. */
  private schedule(delay: number) {
    this.timer = setTimeout(() => {
      this.running = this.check().then((next) => {
        if (this.active) this.schedule(next);
      });
    }, delay);
  }

  /** Recheck the shared state under lock before paging, including on a cold start. */
  async check(): Promise<number> {
    const chat = this.queue.targets.find((t) => t.channel === 'TELEGRAM');
    if (!chat) return silence;
    try {
      const next = await this.db.$transaction(async (tx) => {
        const state = await lock(tx);
        if (!state.lastResultAt || state.offline) return silence;
        const now = await readDatabaseTime(tx);
        const remaining =
          state.lastResultAt.getTime() + silence - now.getTime();
        if (remaining > 0) return Math.min(silence, remaining);
        // The previous API can still commit results after the monitor migration.
        // Consult history only when the stored clock would otherwise raise an alarm.
        const latest = await tx.scrapeRun.findFirst({
          where: {
            trigger: { in: ['LOCAL', 'GITHUB_ACTIONS'] },
            completionHash: { not: null },
            finishedAt: { gt: state.lastResultAt },
          },
          orderBy: { finishedAt: 'desc' },
          select: { finishedAt: true },
        });
        if (latest?.finishedAt) {
          state.lastResultAt = latest.finishedAt;
          await tx.scraperMonitor.update({
            where: { id: 1 },
            data: { lastResultAt: latest.finishedAt },
          });
          const delay = latest.finishedAt.getTime() + silence - now.getTime();
          if (delay > 0) return Math.min(delay, silence);
        }
        if (!(await tx.source.count({ where: { isEnabled: true } })))
          return silence;
        await transition(tx, chat.recipient, state.lastResultAt, now);
        return 0;
      });
      if (next) return next;
      this.worker.wake();
      return silence;
    } catch {
      this.log.error(
        'Scraper availability check failed. Retrying in one minute.',
      );
      return minute;
    }
  }

  /** Drain an in-flight transaction without leaving a restart timer behind. */
  async onModuleDestroy() {
    this.active = false;
    clearTimeout(this.timer);
    await this.running;
  }
}
