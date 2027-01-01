import { expect, it, vi } from 'vitest';
import type { OwnerAuthService } from '../auth/owner-auth.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { NotificationQueue } from './notification-queue.js';
import type { NotificationWorker } from './notification-worker.js';
import { TelegramController } from './telegram.controller.js';

it('requires a current failed Telegram receipt, confirmation, session and origin before one retry', async () => {
  const auth = { owner: vi.fn(), checkOrigin: vi.fn() };
  const findMany = vi.fn(),
    updateMany = vi
      .fn()
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
  const worker = { wake: vi.fn() };
  const targets = [{ channel: 'EMAIL', recipient: 'private' }];
  const controller = new TelegramController(
    auth as unknown as OwnerAuthService,
    { notification: { findMany, updateMany } } as unknown as PrismaService,
    { targets } as unknown as NotificationQueue,
    worker as unknown as NotificationWorker,
  );
  await expect(controller.list('cookie')).rejects.toThrow('disabled');
  const chat = {
    channel: 'TELEGRAM',
    recipient: '12345',
    sourceRunId: null,
    isMonitor: false,
  };
  targets.push(chat);
  const date = new Date();
  const id = '6eae22d9-4cdb-4e34-a032-49153dcb8d91';
  findMany.mockResolvedValue([
    {
      id,
      job: { title: 'Engineer', company: 'Example' },
      attempts: 1,
      status: 'FAILED',
      errorMessage: 'Delivery unconfirmed',
      updatedAt: date,
      createdAt: date,
      manualRetryAt: null,
    },
  ]);
  const rows = await controller.list('cookie');
  expect(rows).toEqual([
    {
      id,
      title: 'Engineer',
      company: 'Example',
      attempts: 1,
      status: 'FAILED',
      reason: 'Delivery unconfirmed',
      createdAt: date.toISOString(),
      updatedAt: date.toISOString(),
      retried: false,
    },
  ]);
  expect(findMany).toHaveBeenCalledWith(
    expect.objectContaining({ take: 20, where: chat }),
  );
  const retry = (data: unknown) => controller.retry('cookie', 'origin', data);
  const data = { id, updatedAt: date.toISOString(), confirmedMissing: true };
  await expect(retry({ ...data, confirmedMissing: false })).rejects.toThrow(
    'Confirm',
  );
  auth.checkOrigin.mockImplementationOnce(() => {
    throw Error('foreign');
  });
  await expect(retry(data)).rejects.toThrow('foreign');
  expect(updateMany).not.toHaveBeenCalled();
  expect(await retry(data)).toEqual({ queued: true });
  expect(auth.owner).toHaveBeenCalledWith('cookie');
  expect(auth.checkOrigin).toHaveBeenCalledWith('origin');
  expect(updateMany).toHaveBeenCalledWith({
    where: {
      ...chat,
      id,
      updatedAt: date,
      manualRetryAt: null,
      status: 'FAILED',
      body: { not: null },
    },
    data: {
      manualRetryAt: expect.any(Date),
      availableAt: expect.any(Date),
      status: 'PENDING',
      attempts: 0,
      errorMessage: null,
    },
  });
  await expect(retry(data)).rejects.toThrow('already retried');
  expect(worker.wake).toHaveBeenCalledOnce();
});
