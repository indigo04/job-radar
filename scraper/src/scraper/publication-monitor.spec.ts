import { Logger } from '@nestjs/common';
import { describe, it, expect, vi, afterEach } from 'vitest';
import * as timing from '../common/utils/delay.js';
import { PublicationMonitor } from './publication-monitor.js';
import { inspectPage as inspectListing } from './publication-evidence.js';

const target = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  externalId: '42',
  title: 'Web Developer',
  url: 'https://djinni.co/jobs/42-web-developer/',
  lastSeenAt: '2026-12-01T00:00:00.000Z',
  statusCheckedAt: null,
};
const inactive = '<h1>Web Developer <span class="badge">Неактивна</span></h1>';
function setup(targets: (typeof target)[]) {
  const pause = vi.spyOn(timing, 'delay').mockResolvedValue();
  const reportPublications = vi.fn().mockResolvedValue({ applied: 1 });
  const duePublications = vi.fn().mockResolvedValue({ targets });
  const getListing = vi.fn().mockResolvedValue(inactive);
  const getJobicoListing = vi.fn();
  const monitor = new PublicationMonitor(
    { duePublications, reportPublications },
    { getListing, getJobicoListing },
  );
  return {
    monitor,
    reportPublications,
    duePublications,
    getListing,
    getJobicoListing,
    pause,
  };
}

afterEach(() => vi.restoreAllMocks());

describe('Original listing status', () => {
  it.each([
    ['DJINNI', inactive, 'CLOSED'],
    [
      'DJINNI',
      '<h1>Web  Developer <span class="badge">Inactive</span></h1>',
      'CLOSED',
    ],
    ['DJINNI', '<h1>Web Developer Неактивна</h1>', 'UNKNOWN'],
    [
      'DJINNI',
      '<h1>Other <span class="badge">Неактивна</span></h1>',
      'UNKNOWN',
    ],
    ['DOU', '<h1>Web&nbsp;Developer (вакансія неактивна)</h1>', 'CLOSED'],
    ['DOU', '<h1>Other (вакансія неактивна)</h1>', 'UNKNOWN'],
    ['DOU', '<h1> Web Developer </h1><p>(вакансія неактивна)</p>', 'LISTED'],
    ['DOU', '<title>Challenge</title>', 'UNKNOWN'],
  ] as const)('interprets %s heading in %s as %s', (source, html, result) => {
    expect(inspectListing(source, target.title, html)).toBe(result);
  });

  it('requests only an exact provider URL and ID and reports the original snapshots', async () => {
    const foreign = {
      ...target,
      url: 'https://djinni.co.example.org/jobs/42-web-developer/',
    };
    const mismatch = { ...target, externalId: '7' };
    const { monitor, reportPublications, getListing, pause } = setup([
      foreign,
      mismatch,
      target,
    ]);
    await monitor.review('DJINNI');
    expect(pause).toHaveBeenCalledExactlyOnceWith(2000);
    expect(getListing).toHaveBeenCalledExactlyOnceWith(target.url);
    expect(reportPublications).toHaveBeenCalledWith({
      source: 'DJINNI',
      checks: [
        { ...foreign, result: 'UNKNOWN' },
        { ...mismatch, result: 'UNKNOWN' },
        { ...target, result: 'CLOSED' },
      ],
    });
  });

  it('stops on a network error without treating the page as closed', async () => {
    const dou = {
      ...target,
      url: 'https://jobs.dou.ua/companies/tov-zia/vacancies/42/',
    };
    const { monitor, reportPublications, getListing } = setup([dou, dou]);
    getListing.mockRejectedValueOnce(new Error('429'));
    await monitor.review('DOU');
    expect(getListing).toHaveBeenCalledOnce();
    expect(reportPublications).toHaveBeenCalledWith({
      source: 'DOU',
      checks: [{ ...dou, result: 'UNKNOWN' }],
    });
  });

  it('keeps a committed collection successful when the check API is offline', async () => {
    const { monitor, duePublications, reportPublications } = setup([]);
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    await monitor.review('DOU');
    duePublications.mockRejectedValueOnce(new Error('sensitive'));
    await monitor.review('DOU');
    expect(warn).toHaveBeenCalledExactlyOnceWith({
      event: 'publications.check_failed',
      source: 'DOU',
    });
    expect(reportPublications).not.toHaveBeenCalled();
  });
});

it('checks Robota status via the public API and isolates invalid JSON', async () => {
  const row = { ...target, url: 'https://robota.ua/company7/vacancy42' };
  const { monitor, getListing, reportPublications } = setup([row, row]);
  getListing
    .mockResolvedValueOnce('{"id":42,"notebookId":7,"isActive":false}')
    .mockResolvedValueOnce('malformed');
  await monitor.review('ROBOTA_UA');
  expect(getListing).toHaveBeenCalledWith(
    'https://api.rabota.ua/vacancy/?id=42',
  );
  expect(reportPublications).toHaveBeenCalledWith({
    source: 'ROBOTA_UA',
    checks: [
      { ...row, result: 'CLOSED' },
      { ...row, result: 'UNKNOWN' },
    ],
  });
});
it('checks the Jobico slug without requesting the tracking URL', async () => {
  const row = {
    ...target,
    url: 'https://jobico.io/jobs/web-dev?utm_source=feed',
    externalId: 'abcdef123456abcdef123456',
  };
  const { monitor, getListing, getJobicoListing, reportPublications } = setup([
    row,
  ]);
  getJobicoListing.mockResolvedValue({
    jsonrpc: '2.0',
    id: 1,
    result: { structuredContent: { found: false } },
  });
  await monitor.review('JOBICO');
  expect(getListing).not.toHaveBeenCalled();
  expect(getJobicoListing).toHaveBeenCalledExactlyOnceWith('web-dev');
  expect(reportPublications).toHaveBeenCalledWith({
    source: 'JOBICO',
    checks: [{ ...row, result: 'CLOSED' }],
  });
});
it.each([
  ['WEB3_CAREER', 'https://web3.career/web-dev/42', 410, 'CLOSED'],
  ['WEB3_CAREER', 'https://web3.career/web-dev/42', 404, 'UNKNOWN'],
  ['WEB3_CAREER', 'https://web3.career/web-dev/42', undefined, 'UNKNOWN'],
  ['ROBOTA_UA', 'https://robota.ua/company7/vacancy42', 410, 'UNKNOWN'],
  ['DOU', 'https://jobs.dou.ua/companies/test/vacancies/42/', 410, 'UNKNOWN'],
  ['DJINNI', target.url, 410, 'UNKNOWN'],
] as const)(
  'limits permanent removal to canonical expanded pages for %s %s %s',
  async (source, url, status, result) => {
    const row = { ...target, url };
    const { monitor, getListing, reportPublications } = setup([row]);
    getListing.mockRejectedValue({
      isAxiosError: true,
      response: status ? { status } : undefined,
    });
    await monitor.review(source);
    expect(reportPublications).toHaveBeenCalledWith({
      source,
      checks: [{ ...row, result }],
    });
  },
);
