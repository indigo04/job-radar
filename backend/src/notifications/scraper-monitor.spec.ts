import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { NotificationQueue } from './notification-queue.js';
import type { NotificationWorker } from './notification-worker.js';
import { recordAutomaticResult, ScraperWatchdog } from './scraper-monitor.js';

const now = new Date('2027-01-01T10:05:00Z');
const threshold = 60 * 60_000;
const old = new Date(+now - threshold);

/** Keep the database clock independent of the timer and return a locked row. */
function fixture(
  lastResultAt: Date | null = old,
  offline = false,
  enabled = true,
) {
  const state = { id: 1, offline, lastResultAt };
  const tx = {
    $queryRaw: vi.fn(async (sql: TemplateStringsArray) =>
      sql[0].includes('FOR UPDATE') ? [state] : [{ now }],
    ),
    source: { count: vi.fn().mockResolvedValue(1) },
    scrapeRun: { findFirst: vi.fn().mockResolvedValue(null) },
    scraperMonitor: { update: vi.fn() },
    notification: { create: vi.fn().mockResolvedValue({ id: 'event' }) },
  };
  const transaction = vi.fn(
    async (work: (client: typeof tx) => Promise<number>) => work(tx),
  );
  const wake = vi.fn();
  const queue = {
    targets: enabled
      ? [{ channel: 'TELEGRAM', recipient: '12345', token: 'test' }]
      : [],
  } as unknown as NotificationQueue;
  const monitor = new ScraperWatchdog(
    { $transaction: transaction } as unknown as PrismaService,
    queue,
    { wake } as unknown as NotificationWorker,
  );
  const record = (trigger: 'MANUAL' | 'LOCAL' | 'GITHUB_ACTIONS') =>
    recordAutomaticResult(
      tx as unknown as Prisma.TransactionClient,
      queue,
      trigger,
      now,
    );
  return { tx, wake, transaction, monitor, record };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('automatic scraper silence', () => {
  it('waits until the deadline and never pages before arming or twice for one outage', async () => {
    for (const f of [
      fixture(null),
      fixture(old, true),
      fixture(new Date(+now + 1000)),
    ]) {
      expect(await f.monitor.check()).toBe(threshold);
      expect(f.tx.notification.create).not.toHaveBeenCalled();
    }
    const almost = fixture(new Date(+old + 1));
    expect(await almost.monitor.check()).toBe(1);
    expect(almost.tx.scrapeRun.findFirst).not.toHaveBeenCalled();
    expect(almost.wake).not.toHaveBeenCalled();
    const paused = fixture();
    paused.tx.source.count.mockResolvedValue(0);
    expect(await paused.monitor.check()).toBe(threshold);
    expect(paused.tx.notification.create).not.toHaveBeenCalled();
  });

  it('uses results committed by the previous API during deployment', async () => {
    const f = fixture();
    const finishedAt = new Date(+now - 60_000);
    f.tx.scrapeRun.findFirst.mockResolvedValue({ finishedAt });
    expect(await f.monitor.check()).toBe(threshold - 60_000);
    expect(f.tx.scraperMonitor.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { lastResultAt: finishedAt },
    });
    expect(f.wake).not.toHaveBeenCalled();
    expect(f.tx.notification.create).not.toHaveBeenCalled();
  });

  it('uses the latest real result to measure a genuine gap across releases', async () => {
    const f = fixture(new Date(+old - threshold));
    f.tx.scrapeRun.findFirst.mockResolvedValue({ finishedAt: old });
    await f.monitor.check();
    expect(f.tx.notification.create.mock.calls[0][0].data.body).toContain(
      '60 хв',
    );
    expect(f.wake).toHaveBeenCalledOnce();
  });

  it('marks one warning as current at the exact deadline and wakes only after commit', async () => {
    const f = fixture();
    expect(await f.monitor.check()).toBe(threshold);
    expect(f.tx.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          channel: 'TELEGRAM',
          recipient: '12345',
          isMonitor: true,
          body: expect.stringContaining('60 хв'),
        }),
      }),
    );
    expect(f.tx.scraperMonitor.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { offline: true, eventId: 'event', lastResultAt: old },
    });
    expect(f.wake).toHaveBeenCalledOnce();
    expect(f.wake).toHaveBeenCalledAfter(f.tx.scraperMonitor.update);
  });

  it('does not invent an outage on database errors or wake the worker on rollback', async () => {
    const f = fixture();
    const log = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    f.tx.scraperMonitor.update.mockRejectedValue(Error('private'));
    expect(await f.monitor.check()).toBe(60_000);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('Retrying'));
    expect(f.wake).not.toHaveBeenCalled();
  });

  it('leaves the timer and database idle without Telegram', async () => {
    vi.useFakeTimers();
    const f = fixture(old, false, false);
    f.monitor.start();
    expect(vi.getTimerCount()).toBe(0);
    expect(await f.monitor.check()).toBe(threshold);
    expect(await f.record('LOCAL')).toBe(false);
    expect(f.transaction).not.toHaveBeenCalled();
    expect(f.tx.$queryRaw).not.toHaveBeenCalled();
  });

  it('checks on startup, schedules one deadline and drains in-flight shutdown', async () => {
    vi.useFakeTimers();
    const f = fixture(new Date(+old + 10));
    f.monitor.start();
    f.monitor.start();
    await vi.advanceTimersByTimeAsync(9);
    expect(f.transaction).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(1);
    await f.monitor.onModuleDestroy();
    expect(f.transaction).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('arms on the first result and never rewinds for late or manual results', async () => {
    const f = fixture(null);
    expect(await f.record('MANUAL')).toBe(false);
    expect(f.tx.$queryRaw).not.toHaveBeenCalled();
    expect(await f.record('LOCAL')).toBe(false);
    expect(f.tx.scraperMonitor.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { lastResultAt: now },
    });
    const later = fixture(new Date(+now + 1));
    expect(await later.record('GITHUB_ACTIONS')).toBe(false);
    expect(later.tx.scraperMonitor.update).not.toHaveBeenCalled();
  });

  it.each([
    ['LOCAL', 'MacBook'],
    ['GITHUB_ACTIONS', 'GitHub Actions'],
  ] as const)('recovers on %s', async (trigger, runner) => {
    const f = fixture(old, true);
    expect(await f.record(trigger)).toBe(true);
    expect(f.tx.notification.create.mock.calls[0][0].data.body).toContain(
      runner,
    );
    expect(f.tx.scraperMonitor.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { offline: false, eventId: 'event', lastResultAt: now },
    });
  });
});
