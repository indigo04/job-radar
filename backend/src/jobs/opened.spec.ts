import { Test } from '@nestjs/testing';
import { it, expect, vi } from 'vitest';
import { OwnerAuthService } from '../auth/owner-auth.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OpenedController } from './opened.controller.js';
import { withOpened } from './opened.js';

it('marks only a visible publication for the authenticated user and isolates other readers', async () => {
  const input = {
    jobId: '50068f65-6375-4ec1-8c1b-d82088f0cd60',
    publishedAt: null,
  };
  const owner = vi.fn().mockResolvedValue({ id: 'owner' });
  const checkOrigin = vi.fn();
  const tx = {
    $queryRaw: vi.fn(),
    job: { findFirst: vi.fn() },
    openedPublication: { createMany: vi.fn(), findMany: vi.fn() },
  };
  const db = { $transaction: (run: (client: typeof tx) => unknown) => run(tx) };
  const module = await Test.createTestingModule({
    controllers: [OpenedController],
    providers: [
      { provide: OwnerAuthService, useValue: { owner, checkOrigin } },
      { provide: PrismaService, useValue: db },
    ],
  }).compile();
  const controller = module.get(OpenedController);
  await expect(
    controller.record(undefined, undefined, {}),
  ).rejects.toMatchObject({ status: 400 });
  await expect(
    controller.record('cookie', 'origin', input),
  ).rejects.toMatchObject({ status: 404 });
  expect(tx.openedPublication.createMany).not.toHaveBeenCalled();
  tx.job.findFirst.mockResolvedValue({ id: input.jobId });
  expect(await controller.record('cookie', 'origin', input)).toEqual({
    opened: true,
  });
  expect(checkOrigin).toHaveBeenCalledWith('origin');
  expect(tx.openedPublication.createMany).toHaveBeenCalledWith({
    data: [{ jobId: input.jobId, userId: 'owner' }],
    skipDuplicates: true,
  });
  const client = tx as unknown as PrismaService;
  const posts = [{ id: input.jobId }, { id: 'other' }];
  expect(await withOpened(client, undefined, posts)).toEqual(posts);
  expect(await withOpened(client, 'owner', [])).toEqual([]);
  expect(tx.openedPublication.findMany).not.toHaveBeenCalled();
  tx.openedPublication.findMany.mockResolvedValue([{ jobId: input.jobId }]);
  expect(await withOpened(client, 'owner', posts)).toEqual([
    { id: input.jobId, opened: true },
    { id: 'other', opened: false },
  ]);
  expect(tx.openedPublication.findMany.mock.calls[0][0].where.userId).toEqual(
    'owner',
  );
});
