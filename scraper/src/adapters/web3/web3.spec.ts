import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { expect, it, vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import { delay } from '../../common/utils/delay.js';
import { HttpService } from '../../http/http.service.js';
import { executeSourceAdapter } from '../../scraper/scraper.service.js';
import { AshbyWeb3Adapter, LeverWeb3Adapter } from './web3.adapter.js';
import { parseAshby, parseLever } from './web3.parser.js';

vi.mock('../../common/utils/delay.js', () => ({ delay: vi.fn() }));
const id = 'ea70b666-3559-406e-b51b-356af613e033';
const ashby = {
  id,
  isListed: true,
  title: 'Smart Contract Engineer',
  descriptionPlain: 'Develop Solidity contracts with Foundry.',
  jobUrl: 'https://jobs.ashbyhq.com/uniswap/' + id,
  employmentType: 'FullTime',
  location: 'Europe',
  secondaryLocations: [{ location: 'Europe' }, { location: 'Ukraine' }],
  workplaceType: 'Remote',
  publishedAt: '2026-12-01T12:00:00.000+00:00',
  applyUrl: 'https://unexpected.example',
};
const lever = {
  id,
  text: 'Junior Full Stack Developer',
  descriptionPlain: 'Build web applications.',
  additionalPlain: 'Worldwide',
  hostedUrl: 'https://jobs.lever.co/coingecko/' + id,
  workplaceType: 'hybrid',
  createdAt: Date.parse(ashby.publishedAt),
  categories: {
    location: 'Paris',
    allLocations: ['Paris', 'London'],
    commitment: 'Part-time',
  },
  lists: [
    {
      text: 'Requirements',
      content:
        '<li>React &amp; TypeScript</li><li>Node.js</li><script>tracking</script>',
    },
  ],
};

it('keeps explicit engineering roles and rejects industry keywords, hidden jobs and non-development work', () => {
  const titles = [
    'Sales Manager Web3',
    'Web3 Business Developer',
    'Blockchain Analyst Intern',
    'Web3 Quality Assurance Engineer',
    'Blockchain Investigator',
    'Marketing Developer',
    'Automation QA Engineer (JS)',
    'Product Manager, Frontend',
    'Developer Relations Engineer',
    'Software Engineer in Test',
    'Developer Advocate',
    'Blockchain Security Engineer',
    'Mobile Software Engineer',
    'Software Engineer - React Native',
    'AML/KYC Analyst',
    'Support Engineer',
    'Blockchain Consultant',
    'Recruiter',
    'Analyst',
    'Operations Engineer',
  ];
  expect(
    parseAshby(
      {
        jobs: [
          ...titles.map((title) => ({ title, isListed: true })),
          { ...ashby, isListed: false },
          ashby,
        ],
      },
      'uniswap',
      'Uniswap Labs',
    ),
  ).toEqual([
    {
      externalId: 'uniswap:' + id,
      company: 'Uniswap Labs',
      title: ashby.title,
      url: ashby.jobUrl,
      description: ashby.descriptionPlain,
      publishedAt: ashby.publishedAt,
      city: 'Europe, Ukraine',
      locationTypeText: 'remote',
      employmentTypeText: 'full-time',
    },
  ]);
  expect(
    parseLever(
      titles.map((text) => ({ text })),
      'coingecko',
      'CoinGecko',
    ),
  ).toEqual([]);
});

it('preserves all Lever sections and distinguishes missing metadata from an office requirement', () => {
  const [job] = parseLever([lever], 'coingecko', 'CoinGecko');
  expect(job).toMatchObject({
    city: 'Paris, London',
    employmentTypeText: 'part-time',
    locationTypeText: 'hybrid',
    publishedAt: '2026-12-01T12:00:00.000Z',
    url: lever.hostedUrl,
  });
  expect(job.description).toContain(
    'Requirements\nReact & TypeScript\nNode.js',
  );
  expect(job.description).toContain('Worldwide');
  expect(job.description).not.toContain('tracking');
  const [unknown] = parseLever(
    [{ ...lever, categories: { location: 'Berlin' }, workplaceType: null }],
    'coingecko',
    'CoinGecko',
  );
  expect(unknown).toMatchObject({
    city: 'Berlin',
    locationTypeText: undefined,
    employmentTypeText: undefined,
  });
  expect(
    parseAshby(
      { jobs: [{ ...ashby, workplaceType: 'OnSite' }] },
      'uniswap',
      'Example',
    )[0].locationTypeText,
  ).toBe('office');
});

it('rejects unexpected links, bad dates, empty postings and malformed responses', () => {
  for (const jobUrl of [
    ashby.jobUrl + '?next=x',
    lever.hostedUrl,
    ashby.jobUrl.replace('uniswap', 'fake'),
  ])
    expect(() =>
      parseAshby({ jobs: [{ ...ashby, jobUrl }] }, 'uniswap', 'Uniswap Labs'),
    ).toThrow('Unexpected');
  expect(() =>
    parseAshby(
      { jobs: [{ ...ashby, publishedAt: 'bad' }] },
      'uniswap',
      'Example',
    ),
  ).toThrow();
  expect(() =>
    parseLever(
      [{ ...lever, descriptionPlain: ' ', additionalPlain: null, lists: [] }],
      'coingecko',
      'Example',
    ),
  ).toThrow('Missing');
  expect(() =>
    parseLever({ error: 'unavailable' }, 'coingecko', 'Example'),
  ).toThrow();
});

it('sweeps fixed boards sequentially and isolates missing boards from the other provider', async () => {
  const get = vi.fn(async (url: string) => {
    if (url.endsWith('/uniswap')) return { jobs: [ashby] };
    if (url.endsWith('/coingecko?mode=json')) return [lever];
    return url.includes('ashbyhq') ? { jobs: [] } : [];
  });
  const app = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(HttpService)
    .useValue({ get })
    .compile();
  try {
    const a = app.get(AshbyWeb3Adapter);
    const l = app.get(LeverWeb3Adapter);
    const result = await executeSourceAdapter(a);
    expect(result).toMatchObject({
      status: 'SUCCESS',
      jobs: [
        {
          source: 'ASHBY_WEB3',
          category: 'BLOCKCHAIN',
          company: 'Uniswap Labs',
          workFormat: 'REMOTE',
          url: ashby.jobUrl,
        },
      ],
    });
    expect(result.jobs[0].skills.map((s) => s.toLowerCase())).toContain(
      'solidity',
    );
    const protocol = {
      ...parseAshby({ jobs: [ashby] }, 'uniswap', 'Uniswap Labs')[0],
      title: 'Protocol Engineer',
    };
    expect(a.normalizeJob(protocol).category).toBe('BLOCKCHAIN');
    expect(
      a.normalizeJob({ ...protocol, description: 'Implement TCP protocols.' })
        .category,
    ).toBe('OTHER');
    expect(
      a.normalizeJob({ ...protocol, title: 'Software Engineer' }).category,
    ).toBe('OTHER');
    expect(get).toHaveBeenCalledTimes(7);
    expect(get).toHaveBeenCalledWith(
      'https://api.ashbyhq.com/posting-api/job-board/uniswap',
      { headers: { Accept: 'application/json' }, maxContentLength: 5242880 },
    );
    get.mockRejectedValueOnce(new Error('outage'));
    expect(await executeSourceAdapter(a)).toMatchObject({
      status: 'FAILED',
      jobs: [],
    });
    const second = await executeSourceAdapter(l);
    expect(second).toMatchObject({
      status: 'SUCCESS',
      jobs: [
        {
          source: 'LEVER_WEB3',
          category: 'FULLSTACK',
          company: 'CoinGecko',
          url: lever.hostedUrl,
        },
      ],
    });
    expect(get).toHaveBeenCalledTimes(12);
    expect(delay).toHaveBeenCalledTimes(12);
    expect(delay).toHaveBeenCalledWith(2000);
  } finally {
    await app.close();
  }
});
