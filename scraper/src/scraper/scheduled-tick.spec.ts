import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { JobSource } from '../common/enums/job.enums.js';
import type { ScraperService } from './scraper.service.js';
import { runTick } from './scheduled-tick.js';
import { feedSignal } from './feed-signal.js';

const disk = vi.hoisted(() => new Map<string, string>());
vi.mock('node:fs/promises', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:fs/promises')>()),
  readFile: async (path: string) => disk.get(path),
  writeFile: async (path: string, value: string) => disk.set(path, value),
  rename: async (from: string, to: string) => {
    disk.set(to, disk.get(from)!);
    disk.delete(from);
  },
}));
const D = JobSource.DJINNI;
const O = JobSource.DOU;
const http = { getXml: vi.fn() };
const scraper = { execute: vi.fn() } satisfies Pick<ScraperService, 'execute'>;

/** Mimic public feed links without contacting providers. */
function xml(...ids: number[]) {
  return (
    '<rss><channel>' +
    ids
      .map(
        (id) =>
          '<item><title>Frontend Developer</title><link>https://djinni.co/jobs/' +
          id +
          '-example/</link></item>',
      )
      .join('') +
    '</channel></rss>'
  );
}

function local(...sources: JobSource[]) {
  return runTick('WATCH', sources, scraper, http);
}
function advance(minutes: number) {
  vi.setSystemTime(Date.now() + minutes * 60000);
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-05-01T08:02:00Z'));
  disk.clear();
  http.getXml.mockResolvedValue(xml(5, 4));
  scraper.execute.mockResolvedValue({ sourceResults: [{ status: 'SUCCESS' }] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe('Feed-triggered local collection', () => {
  it.each([
    JobSource.ROBOTA_UA,
    JobSource.ASHBY_WEB3,
    JobSource.LEVER_WEB3,
    JobSource.CAREERS,
    JobSource.WEB3_CAREER,
    JobSource.FIND_WEB3,
    JobSource.JOBICO,
  ])(
    'checks %s on regular ticks without reading an unrelated RSS feed',
    async (source) => {
      expect(await local(source)).toBe(true);
      advance(5);
      expect(await local(source)).toBe(true);
      expect(scraper.execute).toHaveBeenCalledOnce();
      advance(15);
      expect(await local(source)).toBe(true);
      expect(scraper.execute).toHaveBeenCalledTimes(2);
      expect(scraper.execute).toHaveBeenCalledWith({
        sources: [source],
        trigger: 'LOCAL',
        minimumAgeMinutes: 15,
      });
      expect(http.getXml).not.toHaveBeenCalled();
    },
  );
  it('filters only the DOU hint and normalizes links independently of tracking parameters', async () => {
    http.getXml.mockResolvedValueOnce(
      '<rss><channel><item><title>Sales</title><link>/vacancies/42/</link></item><item><title>Full-stack engineer</title><link>/vacancies/23/?ts=10</link></item><item><title>Next.js</title><link>broken</link></item></channel></rss>',
    );
    expect(await feedSignal(O, http)).toEqual(['23']);
    expect(http.getXml).toHaveBeenCalledWith(
      'https://jobs.dou.ua/vacancies/feeds/?remote',
      4194304,
    );
    expect(await feedSignal(D, http)).toEqual(['5', '4']);
    expect(http.getXml).toHaveBeenLastCalledWith(
      expect.stringContaining('djinni.co/jobs/rss/?any_of_keywords='),
      4194304,
    );
  });
  it('checks the initial slot, ignores reordering and checks again after sleep', async () => {
    expect(await local(D)).toBe(true);
    expect(scraper.execute).toHaveBeenCalledWith({
      sources: [D],
      trigger: 'LOCAL',
      minimumAgeMinutes: 15,
    });
    http.getXml.mockResolvedValue(xml(4, 5));
    advance(5);
    expect(await local(D)).toBe(true);
    expect(scraper.execute).toHaveBeenCalledOnce();
    advance(120);
    expect(await local(D)).toBe(true);
    expect(scraper.execute).toHaveBeenCalledTimes(2);
    expect(disk.size).toBe(1);
    expect([...disk.values()][0]).not.toContain('example');
  });
  it('keeps a new ID pending while a recent import or an active lease blocks its collection', async () => {
    await local(D);
    http.getXml.mockResolvedValue(xml(6, 5));
    for (const skipReason of ['FRESH', 'OVERLAPPING_RUN']) {
      advance(5);
      scraper.execute.mockResolvedValueOnce({
        sourceResults: [{ status: 'SKIPPED', skipReason }],
      });
      expect(await local(D)).toBe(true);
    }
    advance(5);
    await local(D);
    expect(scraper.execute).toHaveBeenCalledTimes(4);
    expect(scraper.execute).toHaveBeenLastCalledWith({
      sources: [D],
      trigger: 'LOCAL',
      minimumAgeMinutes: 3,
    });
    expect([...disk.values()][0]).toContain('"6"');
  });
  it('checks a fresh baseline only once, and pauses a disabled source', async () => {
    scraper.execute
      .mockResolvedValueOnce({
        sourceResults: [{ status: 'SKIPPED', skipReason: 'FRESH' }],
      })
      .mockResolvedValueOnce({
        sourceResults: [{ status: 'SKIPPED', skipReason: 'DISABLED' }],
      });
    await local(D, O);
    advance(5);
    await local(D, O);
    expect(http.getXml).toHaveBeenCalledTimes(3);
    expect(scraper.execute).toHaveBeenCalledTimes(2);
  });
  it('isolates invalid feeds and backs off after a failed collection without losing IDs', async () => {
    http.getXml.mockResolvedValueOnce('<html/>');
    scraper.execute.mockResolvedValueOnce({
      sourceResults: [{ status: 'FAILED' }],
    });
    expect(await local(D, O)).toBe(false);
    expect(scraper.execute).toHaveBeenCalledWith(
      expect.objectContaining({ sources: [O] }),
    );
    advance(10);
    await local(D, O);
    expect(http.getXml).toHaveBeenCalledTimes(2);
    advance(5);
    expect(await local(D, O)).toBe(true);
    expect(http.getXml).toHaveBeenCalledTimes(4);
    expect(scraper.execute).toHaveBeenCalledTimes(3);
  });
  it('rejects an empty or unsupported selection before reading feeds', async () => {
    await expect(local()).rejects.toThrow('Configure');
    await expect(local(JobSource.WORK_UA)).rejects.toThrow('Configure');
    expect(http.getXml).not.toHaveBeenCalled();
  });
  it.each([
    [0, 0, true],
    [0, 1, false],
    [1, 0, false],
  ] as const)(
    'maps %i failed and %i partial fallback imports to success=%s',
    async (failed, partial, success) => {
      scraper.execute.mockResolvedValue({
        sourceResults: [
          { source: D, status: 'SUCCESS' },
          ...(failed
            ? [
                {
                  source: O,
                  status: 'FAILED',
                  issues: [
                    { code: 'HTTP_ERROR', httpStatus: 503, message: 'private' },
                  ],
                },
              ]
            : []),
          ...(partial ? [{ source: D, status: 'PARTIAL', issues: [] }] : []),
        ],
        counts: { sources: { failed, partial } },
      });
      const log = vi.spyOn(console, 'log').mockImplementation(() => {});
      expect(await runTick('FALLBACK', [D, O], scraper, http)).toBe(success);
      expect(log.mock.calls).toEqual(
        failed
          ? [['JOBRADAR_SOURCE', O, 'FAILED', 'HTTP_ERROR', 503]]
          : partial
            ? [['JOBRADAR_SOURCE', D, 'PARTIAL', 'UNKNOWN', 0]]
            : [],
      );
      log.mockRestore();
      expect(scraper.execute).toHaveBeenCalledWith({
        sources: [D, O],
        trigger: 'GITHUB_ACTIONS',
        minimumAgeMinutes: 15,
      });
      expect(http.getXml).not.toHaveBeenCalled();
      expect(disk.size).toBe(0);
    },
  );
});
