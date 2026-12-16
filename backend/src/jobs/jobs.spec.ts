import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JobsController, JobsReadGuard } from './jobs.controller.js';
import type { PrismaService } from '../prisma/prisma.service.js';

const db = {
  $transaction: (queries: Promise<unknown>[]) => Promise.all(queries),
  job: { count: vi.fn(), findMany: vi.fn(), findFirst: vi.fn() },
};
const controller = new JobsController(db as unknown as PrismaService);
beforeEach(() => vi.resetAllMocks());

describe('vacancy reads', () => {
  it('lists active jobs in deterministic score order including an empty page', async () => {
    db.job.count.mockResolvedValue(0);
    db.job.findMany.mockResolvedValue([]);
    expect(await controller.list({})).toEqual({
      total: 0,
      items: [],
      page: 1,
      pageSize: 25,
      hasNext: false,
    });
    expect(db.job.findMany.mock.calls[0][0]).toMatchObject({
      where: { isActive: true },
      take: 26,
      skip: 0,
      orderBy: [
        { matchScore: { sort: 'desc', nulls: 'last' } },
        { publishedAt: { sort: 'desc', nulls: 'last' } },
        { firstSeenAt: 'desc' },
        { id: 'asc' },
      ],
    });
  });
  it('combines literal search, filters and pagination; zero is a valid minimum score', async () => {
    db.job.count.mockResolvedValue(3);
    db.job.findMany.mockResolvedValue([{ id: 'second' }, { id: 'third' }]);
    expect(
      await controller.list({
        q: '  50%_  ',
        minScore: '0',
        source: 'DOU',
        category: 'FULLSTACK',
        seniority: 'MIDDLE',
        workFormat: 'REMOTE',
        page: '2',
        pageSize: '1',
        sort: 'newest',
      }),
    ).toEqual({
      total: 3,
      items: [{ id: 'second' }],
      page: 2,
      pageSize: 1,
      hasNext: true,
    });
    const args = db.job.findMany.mock.calls[0][0];
    expect(args).toMatchObject({
      where: {
        isActive: true,
        category: 'FULLSTACK',
        seniority: 'MIDDLE',
        workFormat: 'REMOTE',
        source: { name: 'DOU' },
        matchScore: { gte: 0 },
      },
      take: 2,
      skip: 1,
    });
    expect(db.job.count).toHaveBeenCalledWith({ where: args.where });
    expect(args.where.OR[0]).toEqual({
      title: { contains: '50\\%\\_', mode: 'insensitive' },
    });
    expect(args.orderBy[0]).toHaveProperty('publishedAt');
    expect(args.select).not.toHaveProperty('matchDetails');
  });
  it.each([
    { q: ' ' },
    { page: '0' },
    { pageSize: '101' },
    { minScore: '101' },
    { sort: 'random' },
    { source: ['DOU', 'DJINNI'] },
    { unexpected: 'x' },
  ])('rejects invalid query %j before any database read', async (input) => {
    await expect(controller.list(input)).rejects.toMatchObject({ status: 400 });
    expect(db.job.findMany).not.toHaveBeenCalled();
  });
  it('returns full details only for an active job and reports missing jobs', async () => {
    const row = {
      id: 'example',
      description: 'Requirements',
      url: 'https://example.org',
      matchDetails: { role: 'FULLSTACK' },
    };
    db.job.findFirst.mockResolvedValueOnce(row).mockResolvedValueOnce(null);
    expect(await controller.detail(row.id)).toEqual(row);
    expect(db.job.findFirst.mock.calls[0][0]).toMatchObject({
      where: { id: row.id, isActive: true },
      select: {
        description: true,
        url: true,
        matchDetails: true,
        skills: { orderBy: { name: 'asc' } },
      },
    });
    await expect(controller.detail(row.id)).rejects.toMatchObject({
      status: 404,
    });
  });
});

it('uses only the dedicated read credential even when an ingestion key is configured', async () => {
  const reader = 'c'.repeat(64);
  const writer = 'a'.repeat(64);
  const guard = new JobsReadGuard(
    new ConfigService<Record<string | symbol, unknown>>({
      JOBS_READ_API_KEY: reader,
      INTERNAL_API_KEY: writer,
    }),
    { owner: vi.fn() },
  );
  const request = { headers: { authorization: 'Bearer ' + writer } };
  const context = {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  await expect(guard.canActivate(context)).rejects.toThrow(
    'Invalid vacancy read credentials',
  );
  request.headers.authorization = 'Bearer ' + reader;
  expect(await guard.canActivate(context)).toBe(true);
});
