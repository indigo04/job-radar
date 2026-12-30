import { Logger } from '@nestjs/common';
import { describe, it, expect, vi, afterEach } from 'vitest';
import * as timing from '../common/utils/delay.js';
import { PublicationMonitor, inspectListing } from './publication-monitor.js';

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
  const monitor = new PublicationMonitor(
    { duePublications, reportPublications },
    { getListing },
  );
  return { monitor, reportPublications, duePublications, getListing, pause };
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
