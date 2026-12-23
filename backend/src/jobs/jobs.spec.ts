import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JobsController, JobsReadGuard } from './jobs.controller.js';
import type { PrismaService } from '../prisma/prisma.service.js';

const db = {
  $transaction: (run: (tx: unknown) => Promise<unknown>) => run(db),
  job: { findMany: vi.fn(), findFirst: vi.fn() },
};
const controller = new JobsController(db as unknown as PrismaService);
beforeEach(() => vi.resetAllMocks());

describe('vacancy reads', () => {
  const day = (n: number) => new Date(Date.UTC(2026, 11, n));
  const first = {
    id: 'a',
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
  it('groups before pagination, prioritizes score and uses the latest discovery for newest', async () => {
    for (const [sort, id] of [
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
      if (sort === 'newest') {
        expect(result.items[0].activityAt).toEqual(day(5));
        expect(result.items[0].publications.map((item) => item.name)).toEqual([
          'DOU',
          'DJINNI',
          'DOU',
        ]);
      } else expect(result.items[0].activityAt).toBeNull();
    }
    index();
    db.job.findMany.mockResolvedValueOnce([third]);
    expect(await controller.list({ pageSize: '1', page: '2' })).toMatchObject({
      total: 2,
      hasNext: false,
      items: [{ id: 'c' }],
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
    expect((await controller.list({})).items.map((i) => i.id)).toEqual([
      'a',
      'u',
      'f',
      'v',
      'w',
      'x',
    ]);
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
    { source: ['DOU', 'DJINNI'] },
    { unexpected: 'x' },
  ])('rejects invalid query %j before any database read', async (input) => {
    await expect(controller.list(input)).rejects.toMatchObject({ status: 400 });
    expect(db.job.findMany).not.toHaveBeenCalled();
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
  it('returns full details only for an active job and reports missing jobs', async () => {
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
