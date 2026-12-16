import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
} from '@nestjs/common';

import { ScraperConfigService } from './scraper-config.service.js';

import { ScraperService } from './scraper.service.js';

/** Run local collection on a fixed delay measured from the previous run's completion. */
@Injectable()
export class ScraperScheduler implements OnModuleDestroy {
  private readonly logger = new Logger(ScraperScheduler.name);

  private active = false;

  private timer: ReturnType<typeof setTimeout> | undefined;

  private inFlight: Promise<void> | undefined;

  constructor(
    @Inject(ScraperService)
    private readonly scraper: Pick<ScraperService, 'execute'>,

    @Inject(ScraperConfigService)
    private readonly config: Pick<ScraperConfigService, 'getConfig'>,
  ) {}

  /** Schedule the first interval only when enabled, idle and free of pending work. */
  start(): boolean {
    const config = this.config.getConfig();

    if (!config.schedulerEnabled) {
      return false;
    }

    if (this.active || this.inFlight) {
      return false;
    }

    this.active = true;

    this.scheduleNext();

    return true;
  }

  /** Cancel pending timers and wait for any in-flight collection to settle. */
  async stop(): Promise<void> {
    this.active = false;

    if (this.timer !== undefined) {
      clearTimeout(this.timer);

      this.timer = undefined;
    }

    await this.inFlight;
  }

  /** Drain scheduled work before Nest releases dependencies. */
  onModuleDestroy(): Promise<void> {
    return this.stop();
  }

  /** Arm one timer and reschedule only after the current attempt settles. */
  private scheduleNext(): void {
    if (!this.active) {
      return;
    }

    const intervalMs = this.config.getConfig().intervalMinutes * 60 * 1000;

    this.timer = setTimeout(() => {
      this.timer = undefined;

      if (!this.active) {
        return;
      }

      this.inFlight = this.runOnce().finally(() => {
        this.inFlight = undefined;

        this.scheduleNext();
      });
    }, intervalMs);
  }

  /**
   * Collect enabled sources with a local trigger and log failures without breaking the
   * schedule.
   */
  private async runOnce(): Promise<void> {
    try {
      await this.scraper.execute({
        sources: this.config.getConfig().enabledSources,

        trigger: 'LOCAL',
      });
    } catch {
      this.logger.error({
        event: 'scrape.scheduler.failed',
      });
    }
  }
}
