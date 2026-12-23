import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { describe, it, expect, vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import { HttpService } from '../../http/http.service.js';
import { delay } from '../../common/utils/delay.js';
import { ListingNormalizer } from '../listing.normalizer.js';
import { RobotaAdapter, robotaKeywords } from './robota.adapter.js';
import { parseRobotaJob, searchPage } from './robota.parser.js';

vi.mock('../../common/utils/delay.js', () => ({ delay: vi.fn() }));
const listing = { id: 1, name: 'Junior Frontend Developer' };
const detail = {
  ...listing,
  isActive: true,
  notebookId: 19,
  companyName: 'Example',
  description:
    '<p>React &amp; TypeScript</p><style>hidden</style><p>Remote<br>English B1</p>',
  date: '2026-07-12T13:30:00.1',
  cityName: ' Київ ',
  salaryFrom: 18000,
  salaryTo: 32000,
  contactPerson: 'private',
  contactPhone: 'private',
  clusters: [
    { groups: [{ name: 'Удаленная работа' }, { name: 'Полная занятость' }] },
  ],
};
const page = { start: 0, total: 1, documents: [listing] };

describe('Robota.ua public search', () => {
  it('selects developer titles without domain-only ads or promoted QA listings', () => {
    const names = [
      'Junior Frontend Developer',
      'React Developer',
      'Solidity Engineer',
      'Розробник ПЗ',
      'Senior Software Engineer',
      'Викладачі ІТ-дисциплін (Fullstack + AI)',
      'Legal Counsel Web3',
      'Sales Manager',
      'QA Engineer (JS)',
      'Account Manager (React)',
      'Web3 Analyst',
      'Technical Support Developer',
    ];
    expect(
      searchPage(
        {
          ...page,
          total: 13,
          documents: names.map((name, i) => ({ id: i + 1, name })),
        },
        0,
      ),
    ).toEqual({ ids: [1, 2, 3, 4, 5], more: true });
    expect(searchPage({ start: 0, total: 0, documents: [] }, 0)).toEqual({
      ids: [],
      more: false,
    });
  });
  it('rejects provider errors, repeated offsets and empty nonterminal pages', () => {
    expect(() =>
      searchPage({ ...page, errorMessage: 'unavailable' }, 0),
    ).toThrow();
    expect(() => searchPage(page, 50)).toThrow('offset');
    expect(() => searchPage({ ...page, documents: [] }, 0)).toThrow('empty');
  });
  it('requires a matching ID, active developer role and usable description', () => {
    expect(() => parseRobotaJob(detail, 42)).toThrow();
    expect(parseRobotaJob({ id: 1, isActive: false }, 1)).toBeUndefined();
    expect(
      parseRobotaJob({ ...detail, name: 'Accountant' }, 1),
    ).toBeUndefined();
    expect(() =>
      parseRobotaJob({ ...detail, description: '<script>hidden</script>' }, 1),
    ).toThrow('Missing');
  });
  it.each([
    [0, 0, 25000, '25000 UAH', 'Полная занятость', 'full-time'],
    [11000, 0, 0, 'from 11000 UAH', 'Неповна зайнятість', 'part-time'],
    [null, 45000, 0, 'up to 45000 UAH', 'Дистанційна робота', undefined],
    [null, null, 0, undefined, 'Гібридний формат', undefined],
  ] as const)(
    'interprets bounds %s..%s, fixed %s and named attributes',
    (salaryFrom, salaryTo, salary, salaryText, name, employmentTypeText) => {
      const job = parseRobotaJob(
        {
          ...detail,
          salaryFrom,
          salaryTo,
          salary,
          clusters: [{ groups: [{ name }] }],
          date: '2026-12-20T12:00:00',
        },
        1,
      );
      expect(job).toMatchObject({
        salaryText,
        employmentTypeText,
        publishedAt: '2026-12-20T10:00:00.000Z',
      });
      if (name.startsWith('Гібрид'))
        expect(job?.locationTypeText).toBe('hybrid');
      if (name.startsWith('Дистанційна'))
        expect(job?.locationTypeText).toBe('remote');
    },
  );
  it('allows missing optional fields and keeps explicit offsets', () => {
    const minimal = { ...detail, cityName: null, clusters: null, date: null };
    expect(parseRobotaJob(minimal, 1)).toMatchObject({
      publishedAt: undefined,
      city: undefined,
      locationTypeText: undefined,
    });
    const date = '2026-12-20T12:00:00+02:00';
    expect(parseRobotaJob({ ...minimal, date }, 1)?.publishedAt).toBe(date);
  });
  it('paginates, deduplicates before detail requests, drops closed listings and normalizes through Nest', async () => {
    vi.mocked(delay).mockClear();
    const get = vi.fn().mockImplementation(async (url: string) => {
      const u = new URL(url);
      if (u.searchParams.has('keyWords')) {
        if (u.searchParams.get('keyWords') !== 'frontend') return page;
        if (u.searchParams.get('page') === '0')
          return { ...page, total: 51, documents: Array(50).fill(listing) };
        return { start: 50, total: 51, documents: [{ ...listing, id: 2 }] };
      }
      return u.searchParams.get('id') === '1'
        ? detail
        : { id: 2, isActive: false };
    });
    const app = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(HttpService)
      .useValue({ get })
      .compile();
    try {
      const adapter = app.get(RobotaAdapter);
      const rows = await adapter.fetchJobs();
      expect(rows).toHaveLength(1);
      expect(get).toHaveBeenCalledTimes(robotaKeywords.length + 3);
      expect(delay).toHaveBeenCalledTimes(get.mock.calls.length);
      expect(delay).toHaveBeenCalledWith(2000);
      expect(get.mock.calls[1][0]).toBe(
        'https://api.rabota.ua/vacancy/search?keyWords=frontend&count=50&page=1',
      );
      get.mockClear();
      expect(await adapter.fetchJobs(['1'])).toEqual([]);
      expect(get.mock.calls.filter(([url]) => url.includes('?id='))).toEqual([
        expect.arrayContaining(['https://api.rabota.ua/vacancy/?id=2']),
      ]);
      expect(JSON.stringify(rows)).not.toContain('private');
      const job = adapter.normalizeJob(rows[0]);
      expect(job).toMatchObject({
        externalId: '1',
        source: 'ROBOTA_UA',
        company: 'Example',
        category: 'FRONTEND',
        workFormat: 'REMOTE',
        employmentType: 'FULL_TIME',
        location: 'Київ',
        url: 'https://robota.ua/company19/vacancy1',
        publishedAt: '2026-07-12T10:30:00.100Z',
        salaryMin: 18000,
        salaryMax: 32000,
        currency: 'UAH',
        description: 'React & TypeScript\nRemote\nEnglish B1',
      });
      expect(job.skills.map((x) => x.toLowerCase())).toEqual(
        expect.arrayContaining(['react', 'typescript']),
      );
    } finally {
      await app.close();
    }
  });
  it('limits unbounded searches and does not treat rate limits or invalid responses as closed jobs', async () => {
    const get = vi.fn();
    const adapter = new RobotaAdapter(
      { get } as unknown as HttpService,
      {} as ListingNormalizer,
    );
    get.mockImplementation(async (url: string) => ({
      ...page,
      start: Number(new URL(url).searchParams.get('page')) * 50,
      total: 1000,
    }));
    await expect(adapter.fetchJobs()).rejects.toThrow('ten pages');
    expect(get).toHaveBeenCalledTimes(10);
    for (const error of [
      { isAxiosError: true, response: { status: 404 } },
      { isAxiosError: true, response: { status: 429 } },
      { isAxiosError: true },
      new Error('offline'),
    ]) {
      get.mockImplementation(async (url: string) => {
        if (url.includes('?id=')) throw error;
        return page;
      });
      if ('response' in error && error.response?.status === 404)
        await expect(adapter.fetchJobs()).resolves.toEqual([]);
      else await expect(adapter.fetchJobs()).rejects.toBe(error);
    }
  });
});
