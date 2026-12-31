import { it, expect, vi, afterEach } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import { PublicationChecksController } from './publication-checks.controller.js';
import {
  publicationReport,
  publicationRequest,
} from './schemas/publication-check.schema.js';

const target = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  externalId: '7',
  url: 'https://jobs.dou.ua/companies/example/vacancies/7/',
  title: 'Developer',
  lastSeenAt: '2026-12-01T00:00:00.000Z',
  statusCheckedAt: null,
};
const closed = { ...target, result: 'CLOSED' as const };

function setup() {
  const job = {
    findMany: vi.fn().mockResolvedValue([target]),
    updateMany: vi.fn().mockResolvedValue({ count: 1 }),
  };
  const lock = vi.fn();
  const create = vi.fn();
  const db = {
    job,
    $transaction: (work: (tx: unknown) => unknown) =>
      work({ job, $queryRaw: lock, publicationEvent: { create } }),
  };
  return {
    create,
    controller: new PublicationChecksController(db as unknown as PrismaService),
    job,
    lock,
  };
}

afterEach(() => vi.useRealTimers());

it('includes the six-hour feed and 24-hour inspection boundaries for enabled active postings', async () => {
  vi.useFakeTimers().setSystemTime(new Date('2026-12-02T06:00Z'));
  const { controller, job } = setup();
  expect(await controller.due({ source: 'DOU' })).toEqual({
    targets: [target],
  });
  expect(job.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      take: 3,
      where: {
        source: { name: 'DOU', isEnabled: true },
        isActive: true,
        lastSeenAt: { lte: new Date('2026-12-02T00:00Z') },
        OR: [
          { statusCheckedAt: null },
          { statusCheckedAt: { lte: new Date('2026-12-01T06:00Z') } },
        ],
      },
      orderBy: [
        { statusCheckedAt: { sort: 'asc', nulls: 'first' } },
        { lastSeenAt: 'asc' },
        { id: 'asc' },
      ],
    }),
  );
});

it.each(['UNKNOWN', 'LISTED', 'CLOSED'] as const)(
  'locks and applies only current %s snapshots',
  async (result) => {
    const { controller, job, lock, create } = setup();
    const check = { ...target, result };
    job.updateMany.mockResolvedValueOnce({ count: 0 });
    expect(
      await controller.report({
        source: 'DOU',
        checks: [check, { ...check, externalId: '8' }],
      }),
    ).toEqual({ applied: 1 });
    expect(lock).toHaveBeenCalledBefore(job.updateMany);
    expect(create).toHaveBeenCalledTimes(result === 'CLOSED' ? 1 : 0);
    expect(job.updateMany).toHaveBeenCalledWith({
      where: {
        ...target,
        AND: [
          expect.objectContaining({
            isActive: true,
            source: { name: 'DOU', isEnabled: true },
          }),
        ],
      },
      data: {
        statusCheckedAt: expect.any(Date),
        statusCheckResult: result,
        ...(result === 'CLOSED' ? { isActive: false } : {}),
      },
    });
  },
);

it('rejects other providers, oversized batches and unsupported status values', () => {
  expect(publicationRequest.safeParse({ source: 'WORK_UA' }).success).toBe(
    false,
  );
  for (const checks of [
    [],
    [closed, closed, closed, closed],
    [{ ...closed, result: 'EXPIRED' }],
  ]) {
    expect(publicationReport.safeParse({ source: 'DOU', checks }).success).toBe(
      false,
    );
  }
});
