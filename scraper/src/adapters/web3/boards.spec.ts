import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { it, expect, vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import { HttpService } from '../../http/http.service.js';
import { executeSourceAdapter } from '../../scraper/scraper.service.js';
import { Web3CareerAdapter, FindWeb3Adapter } from './boards.adapter.js';
import { careerJobs, findCards, findDetail } from './boards.parser.js';

vi.mock('../../common/utils/delay.js', () => ({ delay: vi.fn() }));
const json = (
  title: string,
  description = 'Build smart contracts with Solidity.',
) =>
  '<script type="application/ld+json">' +
  JSON.stringify({
    '@type': 'JobPosting',
    title,
    description,
    datePosted: '2026-12-15 12:00:00 +0200',
    hiringOrganization: { name: 'Chain' },
  }) +
  '</script>';
const row = (id: string, title: string) =>
  '<tr data-jobid="' +
  id +
  '"><td><div class="job-title-mobile"><a href="/job/' +
  id +
  '">' +
  title +
  '</a></div><div class="job-company-location"><h3>Chain</h3></div><div class="job-location-mobile">📍 Remote</div></td></tr>';
const html =
  '<table>' +
  row('4', 'Paid ad') +
  row('5', 'Solidity Developer') +
  row('6', 'Sales Manager') +
  row('7', 'Software Engineer') +
  '</table>' +
  json('Sales Manager') +
  json('Solidity Developer') +
  json('Software Engineer', 'Firmware') +
  '<script type="application/ld+json">invalid unrelated schema</script>';
const id = '6b26c63f93bc889a45ffdad8';
const link =
  '<a href="/job/' +
  id +
  '"><span class="JobsPage_rowTitle__x">Frontend Developer</span></a>';
const detail =
  '<main><section><p><strong>Orbit</strong><span> · Europe</span></p><h1>Frontend Developer</h1><time datetime="2026-12-15T00:00:00Z"></time><ul aria-label="Key details"><li>Full-time</li><li>Remote · Europe</li></ul></section><article><div class="prose"><p>React</p><p>Node.js</p></div></article></main>';

it('matches Web3.career schema by company and title rather than row order', () => {
  const jobs = careerJobs(html);
  expect(jobs.map((j) => j.title)).toEqual([
    'Solidity Developer',
    'Software Engineer',
  ]);
  expect(jobs[0]).toMatchObject({
    url: 'https://web3.career/job/5',
    company: 'Chain',
    externalId: '5',
    locationTypeText: 'remote',
    publishedAt: '2026-12-15T10:00:00.000Z',
  });
  expect(
    careerJobs(html.replaceAll('📍 Remote', 'Berlin'))[0].locationTypeText,
  ).toBeUndefined();
  expect(
    careerJobs(html + json('Solidity Developer')).map((x) => x.externalId),
  ).toEqual(['7']);
  expect(() => careerJobs(html.replace('/job/5', '//evil.test/5'))).toThrow(
    'link',
  );
  expect(() => careerJobs(html.replace('/job/5', '/job/6'))).toThrow('link');
  expect(() => careerJobs('<table/>')).toThrow('Missing');
  expect(() => careerJobs('<table>' + row('1', 'Name') + '</table>')).toThrow(
    'Missing',
  );
});
it.each([
  ['2026-12-15T10:00:00+00:00', '2026-12-15T10:00:00.000Z'],
  ['2026-12-15T10:00:00.310Z', '2026-12-15T10:00:00.310Z'],
  ['2027-01-01T00:30:00+02:00', '2026-12-31T22:30:00.000Z'],
  ['2026-12-31 23:30:00 -0330', '2027-01-01T03:00:00.000Z'],
])(
  'normalizes %s alongside legacy dates without changing other postings',
  (date, expected) => {
    const posting = json('Solidity Developer');
    const jobs = careerJobs(
      html.replace(posting, posting.replace('2026-12-15 12:00:00 +0200', date)),
    );
    expect(jobs.map((job) => job.publishedAt)).toEqual([
      expected,
      '2026-12-15T10:00:00.000Z',
    ]);
  },
);

it.each([
  '2027-01-01T12:00:00',
  '2026-02-30T10:00:00+00:00',
  '2026-02-30 12:00:00 +0200',
  '2026-12-15T10:00:00+29:00',
])('rejects invalid or unzoned publication dates such as %s', (date) => {
  expect(() =>
    careerJobs(html.replaceAll('2026-12-15 12:00:00 +0200', date)),
  ).toThrow();
});

it('repairs malformed list markup while preserving technology names and required years', () => {
  const formatted = html.replaceAll(
    'Build smart contracts with Solidity.',
    'strong&amp;gt;Requirements /strong&amp;gt; br&amp;gt; React &amp;amp; TypeScriptHave 4+ years of software engineering experienceHave shipped products.',
  );
  expect(careerJobs(formatted)[0].description).toBe(
    'Requirements\nReact & TypeScript\nHave 4+ years of software engineering experience\nHave shipped products.',
  );
});
it('keeps the original FindWeb3 URL, company and description and rejects mismatched pages', () => {
  const cards = findCards(
    link + link + link.replace('Frontend Developer', 'Account Manager'),
  );
  expect(cards).toHaveLength(1);
  expect(findDetail(cards[0], detail)).toMatchObject({
    url: 'https://findweb3.com/job/' + id,
    company: 'Orbit',
    city: 'Europe',
    locationTypeText: 'remote',
    employmentTypeText: 'Full-time',
    description: 'React\nNode.js',
  });
  expect(
    findDetail(cards[0], detail.replace('Remote', 'On-site')).locationTypeText,
  ).toBe('office');
  expect(
    findDetail(cards[0], detail.replace('Remote', 'Unclear')).locationTypeText,
  ).toBeUndefined();
  expect(() => findCards('')).toThrow('Missing');
  expect(() => findCards(link.replace(id, '../path'))).toThrow();
  expect(() =>
    findDetail(cards[0], detail.replace('Frontend Developer', 'Other')),
  ).toThrow('Mismatched');
  expect(() =>
    findDetail(cards[0], detail.replace('prose', 'other')),
  ).toThrow();
});
it('isolates board leases and fetches only selected FindWeb3 details once', async () => {
  const get = vi.fn(async (url: string) => {
    if (url.startsWith('https://web3.career/')) return html;
    if (url.endsWith('/engineering'))
      return link + link + link.replace(id, 'a'.repeat(24));
    return url.endsWith(id)
      ? detail
      : detail.replace('React', 'Building our internal talent pool');
  });
  const app = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(HttpService)
    .useValue({ get })
    .compile();
  try {
    const first = await executeSourceAdapter(app.get(Web3CareerAdapter));
    expect(first).toMatchObject({
      status: 'SUCCESS',
      jobs: [
        { source: 'WEB3_CAREER', category: 'BLOCKCHAIN', externalId: '5' },
      ],
    });
    expect(get).toHaveBeenCalledTimes(4);
    expect(get).toHaveBeenCalledWith('https://web3.career/front-end-jobs', {
      maxContentLength: 5242880,
      maxRedirects: 0,
    });
    const second = await executeSourceAdapter(app.get(FindWeb3Adapter));
    expect(second).toMatchObject({
      status: 'SUCCESS',
      jobs: [{ source: 'FIND_WEB3', category: 'FRONTEND', externalId: id }],
    });
    expect(get).toHaveBeenCalledTimes(7);
    expect(get).toHaveBeenCalledWith('https://findweb3.com/job/' + id, {
      maxContentLength: 5242880,
      maxRedirects: 0,
    });
    get.mockRejectedValueOnce(new Error('HTTP 503'));
    const partial = await executeSourceAdapter(app.get(Web3CareerAdapter));
    expect(partial).toMatchObject({
      status: 'PARTIAL',
      counts: { rejected: 1 },
      jobs: [{ externalId: '5' }],
    });
    get.mockRejectedValue(new Error('offline'));
    expect(
      (await executeSourceAdapter(app.get(Web3CareerAdapter))).status,
    ).toBe('FAILED');
    expect((await executeSourceAdapter(app.get(FindWeb3Adapter))).status).toBe(
      'FAILED',
    );
  } finally {
    await app.close();
  }
});
