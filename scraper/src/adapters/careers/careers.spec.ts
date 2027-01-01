import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { it, expect, vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import { HttpService } from '../../http/http.service.js';
import { executeSourceAdapter } from '../../scraper/scraper.service.js';
import { planVisit } from '../../scraper/publication-target.js';
import { CareersAdapter } from './careers.adapter.js';
import { breezyEmployers, breezyCards, breezyDetail } from './breezy.js';
import { careerBoards } from './career-boards.js';
import { openings, pages, readPosting } from './careers.parser.js';
import { developerListing } from '../developer-listing.js';

vi.mock('../../common/utils/delay.js', () => ({ delay: vi.fn() }));
const [web, clever, soft] = pages;
const role = 'Junior React Developer';
const webHtml = (href: string) =>
  '<section class="section__vacancies-list"><a class="vacancy-preview" ' +
  href +
  '><span class="title">' +
  role +
  '</span><div class="type">Remote</div><div class="location">Ukraine</div></a></section>';
const webIndex = webHtml('href="/vacancies/react/?ref=ad"');
const webDetail =
  '<h1>' +
  role +
  '</h1><div class="sidebar-content"><div class="content"><p>Build with React.</p><form>Apply</form><script>track()</script></div></div>';
const cleverIndex =
  '<div class="jobs"><a class="job-link" href="/vacancies/node"><h5 class="job-title">Node.js Developer</h5><div class="job-info"><div>Kyiv</div><div></div><div>Office</div></div></a></div>';
const softIndex =
  '<main><a href="/careers/vacancies/fullstack"><p>Remote</p><h3>Fullstack Engineer</h3><span>Ukraine</span></a></main>';
const id = 'ea70b666-3559-406e-b51b-356af613e033';
const ashby = {
  id,
  isListed: true,
  title: 'Software Engineer',
  location: 'Europe',
  secondaryLocations: [],
  workplaceType: 'Remote',
  employmentType: 'FullTime',
  descriptionPlain: 'Develop TypeScript applications.',
  publishedAt: '2026-12-14T10:00:00Z',
  jobUrl: 'https://jobs.ashbyhq.com/resend/' + id,
};

it('verifies each direct card, strips tracking and keeps the job description only', () => {
  const [card] = openings(web, webIndex + webIndex);
  expect(openings(web, webIndex + webIndex)).toHaveLength(1);
  expect(readPosting(web, card, webDetail)).toEqual({
    externalId: 'WebbyLab:react',
    company: 'WebbyLab',
    title: role,
    locationTypeText: 'remote',
    city: 'Ukraine',
    url: web.index + 'react/',
    description: 'Build with React.',
  });
  const job = readPosting(
    clever,
    openings(clever, cleverIndex)[0],
    '<h1>Node.js Developer</h1><div class="job-details"><div class="w-richtext">Node.js</div><div class="w-richtext">Requirements<figure><img></figure><p>Recruiter</p><p><a rel="Linkedin">Contact</a></p></div></div>',
  );
  expect(job).toMatchObject({
    locationTypeText: 'Office',
    city: 'Kyiv',
    description: 'Node.js\nRequirements',
  });
  expect(openings(soft, softIndex)[0].city).toBe('Ukraine');
  expect(openings(web, webIndex.replace(role, 'Sales Manager'))).toEqual([]);
  expect(() =>
    readPosting(web, card, webDetail.replace(role, 'Closed')),
  ).toThrow('Unexpected');
  expect(() => readPosting(web, card, '<h1>' + role + '</h1>')).toThrow(
    'Unexpected',
  );
  expect(() => openings(web, '<div>Blocked</div>')).toThrow('section');
  expect(() => openings(web, webIndex.replace(role, ''))).toThrow('title');
});
it.each([
  '',
  'href="https://other.test/vacancies/x"',
  'href="https://user@webbylab.com/vacancies/x"',
  'href="https://:pass@webbylab.com/vacancies/x"',
  'href="/news/react"',
  'href="/vacancies/a/b"',
])('refuses untrusted links %s', (attr) => {
  expect(() => openings(web, webHtml(attr))).toThrow('Invalid');
});
it.each([
  'VIP Account Manager',
  'Payment Officer',
  'Free Full-Stack Academy',
  'QA Automation Engineer (JavaScript)',
  'Blockchain AML Specialist',
  'Програміст BAS',
  'Sales Manager Web3',
  'Software Engineer in Test',
  'Безкоштовна Академія Full-Stack',
  'React Native Developer',
  'Java Developer',
])('drops %s despite incidental mentions of React', (title) => {
  expect(
    developerListing({ title, description: 'React TypeScript Web3' }),
  ).toBe(false);
});
it('requires relevant evidence and filters candidate pools', () => {
  expect(
    developerListing({
      title: 'Software Engineer',
      description: 'Embedded firmware.',
    }),
  ).toBe(false);
  expect(
    developerListing({
      title: 'Розробник JavaScript',
      description: 'Робота у команді',
    }),
  ).toBe(true);
  expect(
    developerListing({
      title: 'Fullstack Developer',
      description: 'We are building our internal talent pool.',
    }),
  ).toBe(false);
});
const shortId = 'abc123456789';
const entry = {
  id: shortId,
  name: role,
  friendly_id: shortId + '-react',
  url: 'https://uptech.breezy.hr/p/' + shortId + '-react',
  published_date: '2026-12-20T12:00:00Z',
  company: { friendly_id: 'uptech' },
  location: { name: 'Kyiv', is_remote: true },
};
function detail(value = shortId, description = '<p>Build with React.</p>') {
  return (
    '<script type="application/ld+json">' +
    JSON.stringify({
      '@type': 'JobPosting',
      identifier: { value },
      description,
    }) +
    '</script>'
  );
}
it('binds Breezy jobs to employer, immutable ID and validated detail content', () => {
  const cards = (patch: object) =>
    breezyCards(
      [{ ...entry, ...patch }, { name: 'Sales Manager' }],
      'uptech',
      'Uptech',
    );
  expect(cards({})).toHaveLength(1);
  const fallback =
    '<link rel="canonical" href="' +
    entry.url +
    '"><h1>' +
    role +
    '</h1><div class="position-description"><div class="description">React<form>Apply</form></div></div>';
  expect(breezyDetail(cards({})[0], fallback).description).toBe('React');
  for (const invalid of [
    fallback.replace('uptech', 'other'),
    fallback.replace(role, 'Sales'),
    fallback.replace('React<form>', '<form>'),
  ])
    expect(() => breezyDetail(cards({})[0], invalid)).toThrow('Invalid');
  for (const patch of [
    { company: { friendly_id: 'other' } },
    { id: 'aaaaaaaaaaaa' },
    { url: 'https://example.org/evil' },
  ])
    expect(() => cards(patch)).toThrow('Unexpected');
  expect(() => breezyDetail(cards({})[0], detail('other'))).toThrow('Invalid');
  expect(() => breezyDetail(cards({})[0], detail(shortId, '<br>'))).toThrow(
    'Invalid',
  );
  expect(
    cards({ location: { name: 'Kyiv' } })[0].locationTypeText,
  ).toBeUndefined();
  expect(
    cards({
      location: { name: 'Kyiv', remote_details: { value: 'hybrid' } },
    })[0].locationTypeText,
  ).toBe('hybrid');
  expect(
    cards({
      location: {
        name: 'Poland',
        is_remote: true,
        remote_details: { value: 'remote-location' },
      },
    })[0].city,
  ).toBe('Remote only in Poland');
});
it.each([
  ['ideals', 'Ideals'],
  ['uforce', 'UFORCE'],
  ['Sine%20Engineering', 'Sine Engineering'],
] as const)(
  'preserves the Ashby namespace for %s through closure checks',
  (slug, company) => {
    const board = careerBoards[0];
    const url = 'https://jobs.ashbyhq.com/' + slug + '/' + id;
    const [job] = board.parse(
      { jobs: [{ ...ashby, jobUrl: url }] },
      slug,
      board.employers[slug],
    );
    expect(job).toMatchObject({ company, url, externalId: slug + ':' + id });
    expect(planVisit('CAREERS', job.externalId, url)).toEqual({
      kind: 'page',
      url,
    });
    expect(planVisit('CAREERS', job.externalId, ashby.jobUrl)).toBeUndefined();
  },
);

it.each([
  ['apriorit', 'Apriorit'],
  ['developex', 'Developex'],
  ['gunzilla-games', 'Gunzilla Games'],
] as const)(
  'handles empty and newly populated Breezy boards for %s',
  (slug, company) => {
    const employer = breezyEmployers[slug];
    expect(breezyCards([], slug, employer)).toEqual([]);
    const url = entry.url.replace('uptech', slug);
    const [job] = breezyCards(
      [{ ...entry, url, company: { friendly_id: slug } }],
      slug,
      employer,
    );
    expect(job).toMatchObject({
      company,
      url,
      externalId: 'breezy:' + slug + ':' + shortId,
    });
    expect(planVisit('CAREERS', job.externalId, url)).toEqual({
      kind: 'page',
      url,
    });
    expect(planVisit('CAREERS', job.externalId, entry.url)).toBeUndefined();
  },
);

it('keeps the employer namespaces and public board URLs unique', () => {
  const ids = careerBoards.flatMap((board) => Object.keys(board.employers));
  expect(new Set(ids).size).toBe(ids.length);
  expect(careerBoards[0].url('OBRIO')).toBe(
    'https://api.ashbyhq.com/posting-api/job-board/OBRIO',
  );
  expect(careerBoards[1].url('airslate')).toBe(
    'https://api.lever.co/v0/postings/airslate?mode=json',
  );
});

it('fetches only role details and reports partial failure when one employer fails', async () => {
  let failed = false;
  const get = vi.fn(async (url: string) => {
    if (url === entry.url)
      return failed
        ? detail(shortId, 'We are building our internal talent pool.')
        : detail();
    if (url === 'https://uptech.breezy.hr/json') return [entry];
    if (url.includes('.breezy.hr/')) {
      if (failed && url.includes('6037.')) throw Error('offline');
      return [];
    }
    if (url.startsWith('https://api.lever.co/')) {
      if (!url.endsWith('/airslate?mode=json')) return [];
      return [
        {
          id,
          text: 'Product Engineer',
          descriptionPlain: 'Build React interfaces.',
          lists: [],
          createdAt: 1797206400000,
          workplaceType: 'remote',
          hostedUrl: 'https://jobs.lever.co/airslate/' + id,
          categories: { location: 'Ukraine' },
        },
        { text: 'QA Engineer' },
      ];
    }
    if (url === web.index) return webIndex;
    if (url === web.index + 'react/') return webDetail;
    if (url === clever.index)
      return cleverIndex.replace('Node.js Developer', 'Account Manager');
    if (url === soft.index) return softIndex;
    if (url === soft.index + '/fullstack')
      return '<h1>Fullstack Engineer</h1><div class="careers-vacancy-description">Building our internal talent pool.</div>';
    if (url.endsWith('/resend')) return { jobs: [ashby] };
    if (url.endsWith('/linear'))
      return {
        jobs: [
          {
            ...ashby,
            jobUrl: ashby.jobUrl.replace('resend', 'linear'),
            workplaceType: 'OnSite',
          },
        ],
      };
    if (url.endsWith('/restream'))
      return {
        jobs: [
          {
            ...ashby,
            jobUrl: ashby.jobUrl.replace('resend', 'restream'),
            workplaceType: 'Hybrid',
            descriptionPlain: 'Relocation package and TypeScript.',
          },
        ],
      };
    return { jobs: [] };
  });
  const app = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(HttpService)
    .useValue({ get })
    .compile();
  try {
    const adapter = app.get(CareersAdapter);
    const result = await executeSourceAdapter(adapter);
    expect(result.status).toBe('SUCCESS');
    expect(result.jobs.map((x) => x.company)).toEqual([
      'WebbyLab',
      'Restream',
      'Resend',
      'airSlate',
      'Uptech',
    ]);
    expect(result.jobs[0]).toMatchObject({
      source: 'CAREERS',
      category: 'FRONTEND',
      workFormat: 'REMOTE',
    });
    expect(result.jobs.at(-1)).toMatchObject({
      externalId: 'breezy:uptech:' + shortId,
      description: 'Build with React.',
    });
    expect(result.jobs.at(-2)).toMatchObject({
      externalId: 'airslate:' + id,
      workFormat: 'REMOTE',
      title: 'Product Engineer',
    });
    expect(get).toHaveBeenCalledTimes(
      6 +
        Object.keys(breezyEmployers).length +
        careerBoards.reduce(
          (count, board) => count + Object.keys(board.employers).length,
          0,
        ),
    );
    expect(get).toHaveBeenCalledWith(web.index, {
      maxContentLength: 5242880,
      maxRedirects: 0,
    });
    failed = true;
    get
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(
        cleverIndex.replace('Node.js Developer', 'Account Manager'),
      )
      .mockResolvedValueOnce('<main/>')
      .mockRejectedValueOnce(new Error('unavailable'));
    const partial = await executeSourceAdapter(adapter);
    expect(partial.status).toBe('PARTIAL');
    expect(partial.counts.rejected).toBe(3);
    expect(partial.jobs.map((j) => j.company)).toEqual([
      'Restream',
      'Resend',
      'airSlate',
    ]);
  } finally {
    await app.close();
  }
});
