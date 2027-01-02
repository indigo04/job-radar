import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JobsController, JobsReadGuard } from './jobs.controller.js';
import type { PrismaService } from '../prisma/prisma.service.js';

const db = {
  $transaction: (run: (tx: unknown) => Promise<unknown>) => run(db),
  job: { findMany: vi.fn(), findFirst: vi.fn() },
  publicationEvent: { findMany: vi.fn().mockResolvedValue([]) },
};
const controller = new JobsController(db as unknown as PrismaService);
beforeEach(() => {
  vi.resetAllMocks();
  db.publicationEvent.findMany.mockResolvedValue([]);
});

describe('vacancy reads', () => {
  const day = (n: number) => new Date(Date.UTC(2026, 11, n));
  const first = {
    id: 'a',
    isActive: true,
    statusCheckedAt: null,
    title: 'Front-end Developer',
    company: 'Orbit',
    matchScore: 70,
    firstSeenAt: day(1),
    publishedAt: day(1),
    source: { name: 'DOU' },
    url: 'https://example.org/1',
  };
  const second = {
    ...first,
    id: 'b',
    title: 'Frontend developer',
    firstSeenAt: day(4),
    source: { name: 'DJINNI' },
    url: 'https://example.org/2',
  };
  const third = {
    ...first,
    id: 'c',
    firstSeenAt: day(5),
    publishedAt: null,
    url: 'https://example.org/3',
  };
  const separate = {
    ...first,
    id: 'd',
    matchScore: 90,
    firstSeenAt: day(2),
    publishedAt: day(2),
  };
  const description = 'Develop apps in React with TypeScript.';
  function index() {
    db.job.findMany
      .mockResolvedValueOnce([first, separate, second, third])
      .mockResolvedValueOnce([
        { id: 'a', description },
        { id: 'b', description: description.toUpperCase() },
        { id: 'c', description },
        { id: 'd', description: 'Build payroll software.' },
      ]);
  }
  it('returns an empty page without loading any description', async () => {
    db.job.findMany.mockResolvedValue([]);
    expect(await controller.list({})).toEqual({
      total: 0,
      items: [],
      page: 1,
      pageSize: 25,
      hasNext: false,
    });
    expect(db.job.findMany).toHaveBeenCalledTimes(2);
    expect(db.job.findMany.mock.calls[0][0].where).toMatchObject({
      isActive: true,
      matchDetails: { path: ['exclusionReason'] },
    });
  });
  it('groups before pagination, defaults to latest activity and supports explicit score order', async () => {
    for (const [sort, id] of [
      [undefined, 'c'],
      ['score', 'd'],
      ['newest', 'c'],
    ]) {
      index();
      db.job.findMany.mockResolvedValueOnce([{ id }]);
      const result = await controller.list({ pageSize: '1', sort });
      expect(result).toMatchObject({
        total: 2,
        page: 1,
        hasNext: true,
        items: [{ id }],
      });
      expect(db.job.findMany.mock.lastCall![0].where.id.in).toEqual([id]);
      if (sort !== 'score') {
        expect(result.items[0].activityAt).toEqual(day(5));
        expect(result.items[0].publications.map((item) => item.name)).toEqual([
          'DOU',
          'DJINNI',
          'DOU',
        ]);
      } else expect(result.items[0].activityAt).toBeNull();
    }
    index();
    db.job.findMany.mockResolvedValueOnce([separate]);
    expect(await controller.list({ pageSize: '1', page: '2' })).toMatchObject({
      total: 2,
      hasNext: false,
      items: [{ id: 'd' }],
    });
  });
  it('filters each posting before selecting a representative and keeps related links', async () => {
    index();
    db.job.findMany
      .mockResolvedValueOnce([{ id: 'b' }])
      .mockResolvedValueOnce([second]);
    const result = await controller.list({
      q: '  50%_  ',
      minScore: '0',
      source: 'DJINNI',
      category: 'FRONTEND',
      seniority: 'MIDDLE',
      workFormat: 'REMOTE',
    });
    expect(result).toMatchObject({
      total: 1,
      items: [{ id: 'b', activityAt: day(5) }],
    });
    expect(result.items[0].publications.map((p) => p.url)).toEqual([
      third.url,
      second.url,
      first.url,
    ]);
    const args = db.job.findMany.mock.calls[2][0];
    expect(args.where).toMatchObject({
      isActive: true,
      category: 'FRONTEND',
      seniority: 'MIDDLE',
      workFormat: 'REMOTE',
      source: { name: 'DJINNI' },
      matchScore: { gte: 0 },
    });
    expect(args.where.OR[0]).toEqual({
      title: { contains: '50\\%\\_', mode: 'insensitive' },
    });
    expect(db.job.findMany.mock.lastCall![0].select).not.toHaveProperty(
      'matchDetails',
    );
  });
  it('keeps distinct roles and unknown companies apart and breaks equal and missing scores deterministically', async () => {
    const rows = [
      { ...first, id: 'x', company: 'NDA', matchScore: null },
      { ...first, id: 'w', company: 'NDA', matchScore: null },
      { ...first, id: 'v', title: '---', matchScore: null },
      { ...first, id: 'f', company: '---', matchScore: null },
      {
        ...first,
        id: 'u',
        company: 'A',
        matchScore: null,
        firstSeenAt: day(2),
      },
      first,
    ];
    db.job.findMany.mockResolvedValueOnce(rows).mockResolvedValueOnce(rows);
    expect(
      (await controller.list({ sort: 'score' })).items.map((i) => i.id),
    ).toEqual(['a', 'u', 'f', 'v', 'w', 'x']);
  });
  it('accepts small formatting and wording changes but rejects unrelated long descriptions', async () => {
    const text = Array.from({ length: 75 }, (_, i) => 'word' + i).join(' ');
    const rows = [first, second, third];
    db.job.findMany
      .mockResolvedValueOnce(rows)
      .mockResolvedValueOnce([
        { id: 'a', description: text },
        { id: 'b', description: text + ' Apply now' },
        { id: 'c', description: text.replaceAll('word', 'other') },
      ])
      .mockResolvedValueOnce(rows);
    expect(await controller.list({})).toMatchObject({
      total: 2,
      items: [{ id: 'c' }, { id: 'b' }],
    });
  });
  it.each([
    { q: ' ' },
    { page: '0' },
    { pageSize: '101' },
    { minScore: '101' },
    { sort: 'random' },
    { view: 'hidden' },
    { source: ['DOU', 'DJINNI'] },
    { unexpected: 'x' },
  ])('rejects invalid query %j before any database read', async (input) => {
    await expect(controller.list(input)).rejects.toMatchObject({ status: 400 });
    expect(db.job.findMany).not.toHaveBeenCalled();
  });
  it('orders the archive by closure and honors source filters before grouping', async () => {
    const closed = [first, second, separate].map((item, i) => ({
      ...item,
      isActive: false,
      statusCheckedAt: day(10 - i),
    }));
    for (const query of [{}, { sort: 'score' }, { source: 'DJINNI' }]) {
      db.job.findMany.mockResolvedValueOnce(closed).mockResolvedValueOnce([
        { id: 'a', description },
        { id: 'b', description },
        { id: 'd', description: 'Unrelated' },
      ]);
      if (query.source) db.job.findMany.mockResolvedValueOnce([second]);
      db.job.findMany.mockResolvedValueOnce(closed);
      const page = await controller.list({ view: 'archive', ...query });
      expect(page.items[0]).toMatchObject({
        id: query.source ? 'b' : query.sort ? 'd' : 'a',
        closedAt: day(query.source ? 9 : query.sort ? 8 : 10),
      });
      expect(page.total).toBe(query.source ? 1 : 2);
    }
    expect(db.job.findMany.mock.calls[0][0].where).toMatchObject({
      isActive: false,
      statusCheckResult: 'CLOSED',
      matchDetails: { path: ['exclusionReason'] },
    });
  });
  it('retains archived permalinks and separates live applications from historical events', async () => {
    const closed = { ...first, isActive: false, statusCheckedAt: day(9) };
    db.job.findFirst.mockResolvedValueOnce(closed);
    db.job.findMany
      .mockResolvedValueOnce([closed, second])
      .mockResolvedValueOnce([
        { id: 'a', description },
        { id: 'b', description },
      ]);
    db.publicationEvent.findMany.mockResolvedValueOnce([
      { jobId: 'a', observedAt: day(9), kind: 'CLOSED' },
    ]);
    const detail = await controller.detail('a');
    expect(detail.closedAt).toEqual(day(9));
    expect(detail.publications.map((p) => p.id)).toEqual(['b']);
    expect(detail.history.map((event) => [event.name, event.kind])).toEqual([
      ['DOU', 'CLOSED'],
      ['DJINNI', 'FIRST_SEEN'],
      ['DOU', 'FIRST_SEEN'],
    ]);
  });
  it('opens an old notification by ID without replacing its description or losing later URLs', async () => {
    db.job.findFirst.mockResolvedValueOnce({ ...first, description });
    index();
    const detail = await controller.detail('a');
    expect(detail).toMatchObject({
      id: 'a',
      description,
      url: first.url,
      activityAt: day(5),
    });
    expect(detail.publications.map((p) => p.id)).toEqual(['c', 'b', 'a']);
  });
  it('returns only active or confirmed archived details and reports missing jobs', async () => {
    const row = {
      id: 'example',
      description: 'Requirements',
      url: 'https://example.org',
      matchDetails: { role: 'FULLSTACK' },
    };
    db.job.findFirst.mockResolvedValueOnce(row).mockResolvedValueOnce(null);
    db.job.findMany.mockResolvedValueOnce([
      { ...first, id: row.id },
      { ...second, title: 'Unrelated' },
    ]);
    expect(await controller.detail(row.id)).toMatchObject({
      ...row,
      activityAt: null,
      publications: [{ id: row.id }],
    });
    expect(db.job.findFirst.mock.calls[0][0]).toMatchObject({
      where: {
        id: row.id,
        OR: [
          expect.objectContaining({ isActive: true }),
          expect.objectContaining({
            isActive: false,
            statusCheckResult: 'CLOSED',
            statusCheckedAt: { not: null },
          }),
        ],
      },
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
