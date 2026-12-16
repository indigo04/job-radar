import 'reflect-metadata';

import { Logger } from '@nestjs/common';

import { Test, type TestingModule } from '@nestjs/testing';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { JobSource } from '../common/enums/job.enums.js';

import { ScraperService } from './scraper.service.js';

import { ScraperConfigService } from './scraper-config.service.js';

import { ScraperScheduler } from './scraper.scheduler.js';

import type { ScrapeOptions } from '../types/scrape-options.js';

const INTERVAL_MS = 15 * 60 * 1000;

describe('ScraperScheduler', () => {
  let moduleRef: TestingModule;

  let scheduler: ScraperScheduler;

  let enabled: boolean;

  const execute = vi.fn(async (_options: ScrapeOptions): Promise<void> => {});

  beforeEach(async () => {
    enabled = true;

    execute.mockReset();
    execute.mockResolvedValue(undefined);

    moduleRef = await Test.createTestingModule({
      providers: [
        ScraperScheduler,

        {
          provide: ScraperService,

          useValue: {
            execute,
          },
        },

        {
          provide: ScraperConfigService,

          useValue: {
            getConfig: () => ({
              schedulerEnabled: enabled,

              intervalMinutes: 15,

              enabledSources: [JobSource.DJINNI, JobSource.DOU],
            }),
          },
        },
      ],
    }).compile();

    scheduler = moduleRef.get(ScraperScheduler);

    vi.useFakeTimers();
  });

  afterEach(async () => {
    try {
      await scheduler.stop();

      await moduleRef.close();
    } finally {
      vi.useRealTimers();

      vi.restoreAllMocks();
    }
  });

  it('ignores a timer callback already queued when shutdown began', async () => {
    const timer = vi.spyOn(globalThis, 'setTimeout');
    scheduler.start();
    const callback = timer.mock.calls.at(-1)?.[0];
    await scheduler.stop();
    expect(callback).toBeTypeOf('function');
    if (typeof callback === 'function') callback();
    expect(execute).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not start when scheduler is disabled', async () => {
    enabled = false;

    expect(scheduler.start()).toBe(false);

    await vi.advanceTimersByTimeAsync(INTERVAL_MS * 2);

    expect(execute).not.toHaveBeenCalled();
  });

  it('waits for the interval before executing configured sources', async () => {
    expect(scheduler.start()).toBe(true);

    expect(execute).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(INTERVAL_MS - 1);

    expect(execute).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);

    expect(execute).toHaveBeenCalledTimes(1);

    expect(execute).toHaveBeenCalledWith({
      sources: [JobSource.DJINNI, JobSource.DOU],

      trigger: 'LOCAL',
    });
  });

  it('does not create duplicate schedules', async () => {
    expect(scheduler.start()).toBe(true);

    expect(scheduler.start()).toBe(false);

    expect(scheduler.start()).toBe(false);

    await vi.advanceTimersByTimeAsync(INTERVAL_MS);

    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('schedules the next execution only after completion', async () => {
    let release!: () => void;

    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    execute.mockImplementationOnce(async () => {
      await gate;
    });

    scheduler.start();

    try {
      await vi.advanceTimersByTimeAsync(INTERVAL_MS);

      expect(execute).toHaveBeenCalledTimes(1);

      // The first execution is still running.

      await vi.advanceTimersByTimeAsync(INTERVAL_MS * 3);

      expect(execute).toHaveBeenCalledTimes(1);
    } finally {
      release();

      await vi.advanceTimersByTimeAsync(0);
    }

    await vi.advanceTimersByTimeAsync(INTERVAL_MS - 1);

    expect(execute).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);

    expect(execute).toHaveBeenCalledTimes(2);
  });

  it('cancels the pending timer when stopped', async () => {
    scheduler.start();

    await vi.advanceTimersByTimeAsync(INTERVAL_MS / 2);

    await scheduler.stop();

    await vi.advanceTimersByTimeAsync(INTERVAL_MS * 3);

    expect(execute).not.toHaveBeenCalled();
  });

  it('waits for active execution during shutdown', async () => {
    let release!: () => void;

    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    execute.mockImplementationOnce(async () => {
      await gate;
    });

    scheduler.start();

    let stopped = false;

    let stopping: Promise<void> | undefined;

    try {
      await vi.advanceTimersByTimeAsync(INTERVAL_MS);

      expect(execute).toHaveBeenCalledTimes(1);

      stopping = scheduler.stop().then(() => {
        stopped = true;
      });

      await Promise.resolve();

      expect(stopped).toBe(false);

      // Starting during shutdown is forbidden.

      expect(scheduler.start()).toBe(false);
    } finally {
      release();

      await stopping;
    }

    expect(stopped).toBe(true);

    await vi.advanceTimersByTimeAsync(INTERVAL_MS * 3);

    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('continues scheduling after unexpected execution failure', async () => {
    const errorSpy = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    execute.mockRejectedValueOnce(new Error('Unexpected execution failure'));

    scheduler.start();

    await vi.advanceTimersByTimeAsync(INTERVAL_MS);

    expect(execute).toHaveBeenCalledTimes(1);

    expect(errorSpy).toHaveBeenCalledWith({
      event: 'scrape.scheduler.failed',
    });

    await vi.advanceTimersByTimeAsync(INTERVAL_MS);

    expect(execute).toHaveBeenCalledTimes(2);
  });
});
