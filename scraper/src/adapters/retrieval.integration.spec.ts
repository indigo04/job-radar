import { NestFactory } from '@nestjs/core';
import type { INestApplicationContext } from '@nestjs/common';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { AppModule } from '../app.module.js';
import { HttpService } from '../http/http.service.js';
import { AdapterRegistryService } from './adapter-registry.service.js';
import { DjinniAdapter } from './djinni/djinni.adapter.js';
import { DjinniParser } from './djinni/djinni.parser.js';
import { DJINNI_JOB_FIXTURE as posting } from './djinni/djinni.fixture.js';
import { DJINNI_CONFIG } from './djinni/djinni.config.js';
import { DouAdapter } from './dou/dou.adapter.js';
import { DOU_CONFIG } from './dou/dou.config.js';
import { DouParser } from './dou/dou.parser.js';
import { DouMerger } from './dou/dou.merger.js';
import { buildDouSearchUrl } from './dou/dou-url.builder.js';
import {
  DOU_HTML_FIXTURE as list,
  DOU_RSS_FIXTURE as feed,
  DOU_RAW_JOB_FIXTURE as raw,
} from './dou/dou.fixture.js';
import { JobicoAdapter } from './jobico/jobico.adapter.js';
import { Web3CareerAdapter, FindWeb3Adapter } from './web3/boards.adapter.js';
import { CareersAdapter } from './careers/careers.adapter.js';
import { AshbyWeb3Adapter, LeverWeb3Adapter } from './web3/web3.adapter.js';
import { RobotaAdapter } from './robota/robota.adapter.js';
import { JobicoParser } from './jobico/jobico.parser.js';
import { jobicoRawJobSchema } from './jobico/jobico.schema.js';

vi.mock('../common/utils/delay.js', () => ({ delay: vi.fn() }));
let app: INestApplicationContext;
beforeAll(async () => {
  app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
  });
});
afterAll(async () => {
  await app.close();
});
afterEach(() => vi.restoreAllMocks());

describe('Offline collection through the adapter registry', () => {
  it('rejects conflicting source registrations', () => {
    const duplicate = app.get(DjinniAdapter);
    expect(
      () =>
        new AdapterRegistryService(
          duplicate,
          duplicate as unknown as DouAdapter,
          app.get(JobicoAdapter),
          app.get(RobotaAdapter),
          app.get(AshbyWeb3Adapter),
          app.get(LeverWeb3Adapter),
          app.get(CareersAdapter),
          app.get(Web3CareerAdapter),
          app.get(FindWeb3Adapter),
        ),
    ).toThrow('Duplicate adapter registration');
  });
  it('skips invalid JSON-LD blocks and accepts a single posting with no page parameter', () => {
    const parser = new DjinniParser();
    const scripts = ['', '{bad', JSON.stringify(posting)]
      .map((text) => '<script type="application/ld+json">' + text + '</script>')
      .join('');
    expect(parser.parse('<title>Djinni</title>' + scripts)).toMatchObject([
      posting,
    ]);
    expect(
      parser.getNextPageUrl(
        '<div class="pagination"><a class="page-link" href=""></a><a class="page-link" href="?page=2"></a></div>',
        'https://djinni.co/jobs/',
      ),
    ).toBe('https://djinni.co/jobs/?page=2');
  });
  it.each(['empty', 'repeated', 'last', 'limit'])(
    'stops Djinni pagination at %s',
    async (mode) => {
      const http = vi
        .spyOn(app.get(HttpService), 'getHtml')
        .mockResolvedValue('offline');
      const parser = app.get(DjinniParser);
      let id = 0;
      vi.spyOn(parser, 'parse').mockImplementation(() =>
        mode === 'empty'
          ? []
          : [{ ...posting, identifier: mode === 'repeated' ? 1 : ++id }],
      );
      vi.spyOn(parser, 'getNextPageUrl').mockReturnValue(
        mode === 'last' ? undefined : 'https://djinni.co/jobs/?page=2',
      );
      const jobs = await app.get(DjinniAdapter).fetchJobs();
      expect(jobs.map((j) => j.identifier)).toEqual(
        mode === 'limit' ? [1, 2, 3, 4, 5] : mode === 'empty' ? [] : [1],
      );
      expect(http).toHaveBeenCalledTimes(
        mode === 'limit' ? DJINNI_CONFIG.maxPages : mode === 'repeated' ? 2 : 1,
      );
    },
  );
  it.each([
    ['PART_TIME', 'PART_TIME', 'EUR'],
    ['INTERN', 'INTERNSHIP', 'UAH'],
    ['INTERNSHIP', 'INTERNSHIP', 'USD'],
  ])('maps %s and monthly pay', (employmentType, expected, currency) => {
    expect(
      app.get(DjinniAdapter).normalizeJob({
        ...posting,
        employmentType,
        baseSalary: { currency, value: { minValue: 300, unitText: 'MONTH' } },
      }),
    ).toMatchObject({ employmentType: expected, currency, salaryMin: 300 });
  });
  it('joins complete searches, reports partial pairs and deduplicates across queries', async () => {
    const table = vi.spyOn(console, 'table').mockImplementation(() => {});
    const heading = '<div class="b-vacancies-head"><h1>1 вакансія</h1></div>';
    const http = vi
      .spyOn(app.get(HttpService), 'getHtml')
      .mockResolvedValueOnce(list)
      .mockResolvedValueOnce(feed.replaceAll('380563', '999'))
      .mockResolvedValueOnce(
        '<a class="rss" href="/vacancies/feeds/"></a><div id="vacancyListId"></div>',
      )
      .mockResolvedValueOnce('<rss><channel/></rss>')
      .mockImplementation(async (url) =>
        url.includes('/feeds/') ? feed : heading + list,
      );
    const adapter = app.get(DouAdapter);
    const jobs = await adapter.fetchJobs();
    expect(http).toHaveBeenCalledTimes(
      2 * DOU_CONFIG.queries.length * DOU_CONFIG.experienceLevels.length,
    );
    expect(jobs).toHaveLength(1);
    expect(jobs[0].searchKeywords).toContain('Solidity');
    expect(adapter.normalizeJob(jobs[0])).toMatchObject({
      externalId: '380563',
      company: raw.company,
    });
    for (const coverage of ['0.00%', 'N/A', '100.00%'])
      expect(table).toHaveBeenCalledWith(expect.objectContaining({ coverage }));
  });
  it('rejects missing feeds and retains a single undated record', async () => {
    vi.spyOn(app.get(HttpService), 'getHtml').mockResolvedValue(
      '<div id="vacancyListId"></div>',
    );
    await expect(app.get(DouAdapter).fetchJobs()).rejects.toThrow(
      'DOU RSS URL not found',
    );
    const job = { ...raw, publishedAt: undefined };
    expect(new DouMerger().deduplicate([job, job])).toEqual([job]);
  });
  it('omits the remote query flag when disabled', () => {
    const original = DOU_CONFIG.remote;
    try {
      Object.assign(DOU_CONFIG, { remote: false });
      expect(
        new URL(buildDouSearchUrl({ search: 'Node' }, '0-1')).searchParams.has(
          'remote',
        ),
      ).toBe(false);
    } finally {
      Object.assign(DOU_CONFIG, { remote: original });
    }
  });
});
describe('Malformed source data', () => {
  const parser = new DouParser();
  it('rejects unsafe counts and invalid RSS links', () => {
    expect(
      parser.getTotalJobsCount(
        '<div class="b-vacancies-head"><h1>99999999999999999999 вакансій</h1></div>',
      ),
    ).toBeUndefined();
    for (const url of [
      'http://[',
      '/invalid',
      'https://example.org/vacancies/feeds/',
    ])
      expect(
        parser.getRssUrl('<a class="rss" href="' + url + '"></a>'),
      ).toBeUndefined();
  });
  it.each([
    ' ',
    'http://[',
    'https://example.org/companies/a/vacancies/1',
    '/wrong',
  ])('drops invalid links %s from both documents', (href) => {
    expect(() =>
      parser.parseList(list.replace(raw.url + '?from=list', href)),
    ).toThrow('no valid jobs');
    expect(() =>
      parser.parseRss(feed.replace(raw.url + '?utm_source=jobsrss', href)),
    ).toThrow('no valid jobs');
  });
  it('validates card and feed payloads independently of their URLs', () => {
    expect(() => parser.parseList(list.replace(raw.title, ' '))).toThrow(
      'no valid jobs',
    );
    expect(() =>
      parser.parseRss(
        feed.replace(/<description>[\s\S]*?<\/description>/, '<description/>'),
      ),
    ).toThrow('no valid jobs');
    for (const date of ['', 'unknown'])
      expect(
        parser.parseRss(
          feed.replace(
            /<pubDate>.*<\/pubDate>/,
            '<pubDate>' + date + '</pubDate>',
          ),
        )[0].publishedAt,
      ).toBeUndefined();
  });
  it.each([
    ['/logo', 'https://jobs.dou.ua/logo'],
    ['http://x.org', undefined],
    ['http://[', undefined],
  ])('normalizes image %s', (href, expected) => {
    const html = list
      .replace(raw.url, raw.url.slice(0, -1))
      .replace(
        '<a class="company">',
        '<a class="company"><img src="' + href + '">',
      );
    expect(parser.parseList(html)[0]).toMatchObject({
      url: raw.url,
      companyLogo: expected,
    });
  });
  it('rejects multiple Jobico roots and malformed job URLs', () => {
    expect(() =>
      new JobicoParser().parseFeed('<source></source><source></source>'),
    ).toThrow('feed root');
    expect(jobicoRawJobSchema.shape.url.safeParse('::').success).toBe(false);
  });
});
