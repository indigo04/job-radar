import 'reflect-metadata';
import { randomUUID } from 'node:crypto';

import { Test } from '@nestjs/testing';

import type { TestingModule } from '@nestjs/testing';
import { BackendScrapeRun } from './backend-scrape-run.js';
import { DouAdapter } from '../adapters/dou/dou.adapter.js';
import { Logger } from '@nestjs/common';
import { normalizedJobSchema } from '../common/schemas/normalized-job.schema.js';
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
import { BackendApiClientService } from '../backend-api/backend-api-client.service.js';
import { BackendApiError } from '../backend-api/backend-api.errors.js';
import { completeScrapeRunSchema } from '../backend-api/backend-api.schemas.js';

import { JobSource } from '../common/enums/job.enums.js';

import { DjinniAdapter } from '../adapters/djinni/djinni.adapter.js';

import { JobicoAdapter } from '../adapters/jobico/jobico.adapter.js';
import {
  ScraperService,
  SourceExecutorService,
  executeSourceAdapter,
} from './scraper.service.js';

describe('ScraperService integration', () => {
  let moduleRef: TestingModule;
  let service: ScraperService;
  let sourceExecutor: SourceExecutorService;

  const sources = [JobSource.DJINNI, JobSource.DOU].map((name) => ({
    name,
    baseUrl: 'https://example.org',
    isEnabled: true,
    lastAttemptAt: null,
    lastSuccessAt: null,
  }));
  const api = {
    duePublications: vi.fn().mockResolvedValue({ targets: [] }),
    getSources: vi
      .fn<BackendApiClientService['getSources']>()
      .mockResolvedValue({ sources }),
    acquire: vi
      .fn<BackendApiClientService['acquire']>()
      .mockImplementation(async ({ source, requestId }) => ({
        runId: randomUUID(),
        requestId,
        source,
        replayed: false,
        startedAt: new Date().toISOString(),
        leaseExpiresAt: new Date(Date.now() + 300_000).toISOString(),
        heartbeatIntervalSeconds: 60,
      })),
    heartbeat: vi.fn<BackendApiClientService['heartbeat']>(),
    complete: vi.fn<BackendApiClientService['complete']>(),
  };

  /** Model the most recent acquisition in this sequential, single-owner pipeline. */
  async function acknowledge(
    runId: string,
    body: Parameters<BackendApiClientService['complete']>[1],
  ) {
    const { result } = completeScrapeRunSchema.parse(body);
    const { requestId } = api.acquire.mock.lastCall![0];
    const jobsFound = result.jobs.length;
    return {
      ...result,
      runId,
      requestId,
      replayed: false,
      persistence: {
        jobsFound,
        jobsCreated: jobsFound,
        jobsUpdated: 0,
        jobsSkipped: 0,
      },
    };
  }

  beforeAll(async () => {
    vi.stubEnv('SCRAPER_ENABLED_SOURCES', 'DJINNI,DOU');

    vi.stubEnv('SCRAPER_SCHEDULER_ENABLED', 'false');

    vi.stubEnv('SCRAPE_INTERVAL_MINUTES', '15');

    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(BackendApiClientService)
      .useValue(api)
      .compile();
    api.complete.mockImplementation(acknowledge);

    service = moduleRef.get(ScraperService);
    sourceExecutor = moduleRef.get(SourceExecutorService);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    try {
      await moduleRef?.close();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('executes an enabled registered adapter', async () => {
    const adapter = moduleRef.get(DjinniAdapter);

    const fetchSpy = vi.spyOn(adapter, 'fetchJobs').mockResolvedValue([]);

    const result = await service.executeSource(JobSource.DJINNI);

    expect(result.status).toBe('SUCCESS');

    expect(result.source).toBe(JobSource.DJINNI);
    expect(api.duePublications).not.toHaveBeenCalled();

    expect(result.counts.fetched).toBe(0);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('does not execute a disabled adapter', async () => {
    const adapter = moduleRef.get(JobicoAdapter);

    const fetchSpy = vi.spyOn(adapter, 'fetchJobs').mockResolvedValue([]);

    const result = await service.executeSource(JobSource.JOBICO);

    expect(result).toMatchObject({
      source: JobSource.JOBICO,
      status: 'SKIPPED',
      skipReason: 'DISABLED',

      counts: {
        fetched: null,
        normalized: 0,
        rejected: 0,
        duplicates: 0,
      },

      jobs: [],
      issues: [],
    });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(api.getSources).not.toHaveBeenCalled();
  });

  it.each([JobSource.WORK_UA])(
    'skips unregistered source %s',
    async (source) => {
      const result = await service.executeSource(source);

      expect(result).toMatchObject({
        source,
        status: 'SKIPPED',
        skipReason: 'NOT_REGISTERED',
        jobs: [],
        issues: [],
      });
    },
  );

  describe('Multi-source orchestration', () => {
    const D = JobSource.DJINNI;
    const O = JobSource.DOU;
    const J = JobSource.JOBICO;

    it('checks the registry once and keeps distinct credentials through completion', async () => {
      const djinni = vi
        .spyOn(moduleRef.get(DjinniAdapter), 'fetchJobs')
        .mockResolvedValue([]);
      const dou = vi
        .spyOn(moduleRef.get(DouAdapter), 'fetchJobs')
        .mockRejectedValue(new Error('offline'));
      const log = vi
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => {});
      const result = await service.execute({
        sources: [D, O, D, J],
        trigger: 'GITHUB_ACTIONS',
      });
      expect(result.status).toBe('PARTIAL');
      expect(api.getSources).toHaveBeenCalledOnce();
      expect(api.acquire).toHaveBeenCalledTimes(2);
      expect(api.complete).toHaveBeenCalledTimes(2);
      expect(api.heartbeat).not.toHaveBeenCalled();
      expect(api.getSources).toHaveBeenCalledBefore(api.acquire);
      expect(api.acquire).toHaveBeenCalledBefore(djinni);
      expect(djinni).toHaveBeenCalledBefore(api.complete);
      expect(api.complete).toHaveBeenCalledBefore(dou);
      expect(api.duePublications.mock.calls).toEqual([[D]]);
      expect(dou).toHaveBeenCalledBefore(api.duePublications);
      const inputs = api.acquire.mock.calls.map(([input]) => input);
      expect(new Set(inputs.map((input) => input.requestId)).size).toBe(2);
      expect(new Set(inputs.map((input) => input.leaseToken)).size).toBe(2);
      for (const [index, input] of inputs.entries()) {
        expect(input.trigger).toBe('GITHUB_ACTIONS');
        expect(input.source).toBe(result.sources[index]);
        expect(input.requestId).toMatch(/^[a-f0-9-]{36}$/);
        expect(input.leaseToken).toMatch(/^[a-f0-9]{64}$/);
        const lease = await api.acquire.mock.results[index].value;
        expect(api.complete).toHaveBeenNthCalledWith(index + 1, lease.runId, {
          leaseToken: input.leaseToken,
          result: result.sourceResults[index],
        });
        expect(JSON.stringify([result, log.mock.calls])).not.toContain(
          input.leaseToken,
        );
      }
    });

    it.each(['LOCAL', 'GITHUB_ACTIONS'] as const)(
      'shares Jobico freshness across %s checks',
      async (trigger) => {
        const now = Date.now();
        const acquire = vi.fn().mockRejectedValue(new Error('lease requested'));
        const request = (age: number) =>
          new BackendScrapeRun(
            {
              ...api,
              acquire,
              getSources: async () => ({
                sources: [
                  {
                    ...sources[0],
                    name: J,
                    lastSuccessAt: new Date(now - age * 60000).toISOString(),
                  },
                ],
              }),
            } as unknown as BackendApiClientService,
            trigger,
            15,
          ).execute(J, vi.fn());
        expect(await request(59)).toBe('FRESH');
        expect(acquire).not.toHaveBeenCalled();
        await expect(request(60)).rejects.toThrow('lease requested');
        expect(acquire).toHaveBeenCalledOnce();
      },
    );

    it('skips fresh and recently attempted providers independently, including clock skew', async () => {
      const now = Date.now();
      const since = (minutes: number) =>
        new Date(now - minutes * 60000).toISOString();
      api.getSources.mockResolvedValueOnce({
        sources: [
          { ...sources[0], lastSuccessAt: since(-1) },
          { ...sources[1], lastSuccessAt: since(25), lastAttemptAt: since(5) },
        ],
      });
      const opts = {
        sources: [D, O],
        trigger: 'GITHUB_ACTIONS' as const,
        minimumAgeMinutes: 15,
      };
      expect((await service.execute(opts)).sourceResults).toMatchObject([
        { skipReason: 'FRESH' },
        { skipReason: 'RECENT_ATTEMPT' },
      ]);
      expect(api.acquire).not.toHaveBeenCalled();
      api.getSources.mockResolvedValueOnce({
        sources: [
          { ...sources[0], lastAttemptAt: since(5) },
          { ...sources[1], lastSuccessAt: since(14) },
        ],
      });
      expect((await service.execute(opts)).sourceResults).toMatchObject([
        { skipReason: 'RECENT_ATTEMPT' },
        { skipReason: 'FRESH' },
      ]);
      expect(api.acquire).not.toHaveBeenCalled();
    });

    it('collects at the boundary and rechecks the second source after the first commit', async () => {
      const minutesAgo = (n: number) =>
        new Date(Date.now() - n * 60000).toISOString();
      const djinni = vi
        .spyOn(moduleRef.get(DjinniAdapter), 'fetchJobs')
        .mockResolvedValue([]);
      const dou = vi
        .spyOn(moduleRef.get(DouAdapter), 'fetchJobs')
        .mockResolvedValue([]);
      api.getSources
        .mockResolvedValueOnce({
          sources: [
            {
              ...sources[0],
              lastAttemptAt: minutesAgo(16),
              lastSuccessAt: minutesAgo(15),
            },
            sources[1],
          ],
        })
        .mockResolvedValueOnce({
          sources: [{ ...sources[1], lastSuccessAt: minutesAgo(1) }],
        });
      const run = await service.execute({
        sources: [D, O],
        trigger: 'GITHUB_ACTIONS',
        minimumAgeMinutes: 15,
      });
      expect(run.sourceResults).toMatchObject([
        { status: 'SUCCESS' },
        { skipReason: 'FRESH' },
      ]);
      expect(api.getSources).toHaveBeenCalledTimes(2);
      expect(djinni).toHaveBeenCalledOnce();
      expect(dou).not.toHaveBeenCalled();
      api.getSources.mockResolvedValueOnce({
        sources: [{ ...sources[1], lastAttemptAt: minutesAgo(15) }],
      });
      await service.execute({
        sources: [O],
        trigger: 'LOCAL',
        minimumAgeMinutes: 3,
      });
      expect(dou).toHaveBeenCalledOnce();
      await service.execute({
        sources: [D],
        trigger: 'LOCAL',
        minimumAgeMinutes: 3,
      });
      expect(djinni).toHaveBeenCalledTimes(2);
    });

    it('refreshes remote eligibility on each run and skips absent or disabled sources', async () => {
      api.getSources.mockResolvedValueOnce({
        sources: [{ ...sources[0], isEnabled: false }],
      });
      const fetch = vi
        .spyOn(moduleRef.get(DjinniAdapter), 'fetchJobs')
        .mockResolvedValue([]);
      const run = await service.execute({ sources: [D, O], trigger: 'LOCAL' });
      expect(run.sourceResults).toMatchObject([
        { status: 'SKIPPED', skipReason: 'DISABLED' },
        { status: 'SKIPPED', skipReason: 'NOT_REGISTERED' },
      ]);
      expect(api.acquire).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
      expect((await service.executeSource(D)).status).toBe('SUCCESS');
      expect(api.getSources).toHaveBeenCalledTimes(2);
      expect(api.acquire).toHaveBeenCalledWith(
        expect.objectContaining({ trigger: 'MANUAL' }),
      );
    });

    it('shares a registry failure without fetching and releases the lock for the next run', async () => {
      api.getSources.mockRejectedValueOnce(
        new BackendApiError({ kind: 'CONFIGURATION' }),
      );
      const fetch = vi
        .spyOn(moduleRef.get(DjinniAdapter), 'fetchJobs')
        .mockResolvedValue([]);
      const run = await service.execute({
        sources: [D, O, J],
        trigger: 'LOCAL',
      });
      expect(run.counts.sources).toMatchObject({ failed: 2, skipped: 1 });
      expect(api.getSources).toHaveBeenCalledOnce();
      expect(api.acquire).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
      expect((await service.executeSource(D)).status).toBe('SUCCESS');
    });

    it.each([
      ['SOURCE_ALREADY_RUNNING', 409, 'OVERLAPPING_RUN'],
      ['SOURCE_DISABLED', 409, 'DISABLED'],
      ['SOURCE_NOT_FOUND', 404, 'NOT_REGISTERED'],
    ] as const)(
      'skips a source after %s at acquisition',
      async (code, status, skipReason) => {
        api.acquire.mockRejectedValueOnce(
          new BackendApiError({ kind: 'HTTP', status, code }),
        );
        const fetch = vi
          .spyOn(moduleRef.get(DouAdapter), 'fetchJobs')
          .mockResolvedValue([]);
        expect(await service.executeSource(O)).toMatchObject({
          status: 'SKIPPED',
          skipReason,
        });
        expect(fetch).not.toHaveBeenCalled();
        expect(api.complete).not.toHaveBeenCalled();
      },
    );

    it.each([
      new BackendApiError({ kind: 'HTTP', status: 401 }),
      new BackendApiError({ kind: 'NETWORK' }),
      new Error('Unexpected failure'),
    ])(
      'isolates acquisition failure %s and continues to the next source',
      async (error) => {
        api.acquire.mockRejectedValueOnce(error);
        const fetch = vi
          .spyOn(moduleRef.get(DjinniAdapter), 'fetchJobs')
          .mockResolvedValue([]);
        vi.spyOn(moduleRef.get(DouAdapter), 'fetchJobs').mockResolvedValue([]);
        const run = await service.execute({
          sources: [D, O],
          trigger: 'LOCAL',
        });
        expect(run.sourceResults.map((item) => item.status)).toEqual([
          'FAILED',
          'SUCCESS',
        ]);
        expect(fetch).not.toHaveBeenCalled();
        expect(api.complete).toHaveBeenCalledOnce();
      },
    );

    it.each(['PAYLOAD_TOO_LARGE', 'INVALID_REQUEST'] as const)(
      'closes a lease with a bounded failure after local %s',
      async (kind) => {
        vi.spyOn(moduleRef.get(DouAdapter), 'fetchJobs').mockResolvedValue([]);
        api.complete.mockRejectedValueOnce(new BackendApiError({ kind }));
        const result = await service.executeSource(O);
        expect(result).toMatchObject({
          status: 'FAILED',
          jobs: [],
          issues: [{ code: 'EXECUTION_FAILED' }],
        });
        const [id, body] = api.complete.mock.calls[0];
        expect(api.complete).toHaveBeenCalledTimes(2);
        expect(api.complete).toHaveBeenLastCalledWith(id, {
          leaseToken: body.leaseToken,
          result,
        });
      },
    );

    it.each([
      new BackendApiError({ kind: 'TIMEOUT' }),
      new BackendApiError({ kind: 'HTTP', status: 409, code: 'LEASE_EXPIRED' }),
      new Error('Unexpected failure'),
    ])(
      'never replaces a potentially committed body after %s',
      async (error) => {
        vi.spyOn(moduleRef.get(DouAdapter), 'fetchJobs').mockResolvedValue([]);
        api.complete.mockRejectedValueOnce(error);
        expect((await service.executeSource(O)).status).toBe('FAILED');
        expect(api.complete).toHaveBeenCalledOnce();
      },
    );

    it('rejects a receipt belonging to another acquisition', async () => {
      vi.spyOn(moduleRef.get(DouAdapter), 'fetchJobs').mockResolvedValue([]);
      api.complete.mockImplementationOnce(async (id, body) => ({
        ...(await acknowledge(id, body)),
        requestId: randomUUID(),
      }));
      expect(await service.executeSource(O)).toMatchObject({
        status: 'FAILED',
        issues: [{ message: 'Backend API failure: INVALID_RESPONSE' }],
      });
      expect(api.complete).toHaveBeenCalledOnce();
    });

    it('executes unique sources sequentially', async () => {
      const events: string[] = [];

      const djinni = moduleRef.get(DjinniAdapter);
      const dou = moduleRef.get(DouAdapter);

      const djinniFetch = vi
        .spyOn(djinni, 'fetchJobs')
        .mockImplementation(async () => {
          events.push('djinni:start');

          await Promise.resolve();

          events.push('djinni:finish');

          return [];
        });

      const douFetch = vi
        .spyOn(dou, 'fetchJobs')
        .mockImplementation(async () => {
          events.push('dou:start');

          await Promise.resolve();

          events.push('dou:finish');

          return [];
        });

      const result = await service.execute({
        sources: [D, O, D, O],
        trigger: 'MANUAL',
      });

      expect(result.status).toBe('SUCCESS');
      expect(result.trigger).toBe('MANUAL');

      expect(result.sources).toEqual([D, O]);

      expect(result.sourceResults.map((item) => item.source)).toEqual([D, O]);

      expect(events).toEqual([
        'djinni:start',
        'djinni:finish',
        'dou:start',
        'dou:finish',
      ]);

      expect(djinniFetch).toHaveBeenCalledTimes(1);
      expect(douFetch).toHaveBeenCalledTimes(1);

      expect(result.counts).toEqual({
        sources: {
          requested: 2,
          success: 2,
          partial: 0,
          failed: 0,
          skipped: 0,
        },

        jobs: {
          knownFetched: 0,
          sourcesWithoutFetchCount: 0,
          normalized: 0,
          rejected: 0,
          duplicates: 0,
        },
      });

      expect(result.durationMs).toBeGreaterThanOrEqual(0);

      expect(Date.parse(result.startedAt)).not.toBeNaN();

      expect(Date.parse(result.finishedAt)).not.toBeNaN();
    });

    it('continues after adapter fetch failure', async () => {
      vi.spyOn(moduleRef.get(DjinniAdapter), 'fetchJobs').mockRejectedValue(
        new Error('Djinni unavailable'),
      );

      const douFetch = vi
        .spyOn(moduleRef.get(DouAdapter), 'fetchJobs')
        .mockResolvedValue([]);

      const result = await service.execute({
        sources: [D, O],
        trigger: 'LOCAL',
      });

      expect(result.status).toBe('PARTIAL');
      expect(result.trigger).toBe('LOCAL');

      expect(result.sourceResults.map((item) => item.status)).toEqual([
        'FAILED',
        'SUCCESS',
      ]);

      expect(result.sourceResults[0].issues).toEqual([
        {
          stage: 'FETCH',
          code: 'FETCH_FAILED',
          message: 'Djinni unavailable',
        },
      ]);

      expect(douFetch).toHaveBeenCalledTimes(1);

      expect(result.counts.sources).toEqual({
        requested: 2,
        success: 1,
        partial: 0,
        failed: 1,
        skipped: 0,
      });

      expect(result.counts.jobs.sourcesWithoutFetchCount).toBe(1);
    });

    it('preserves disabled source results', async () => {
      vi.spyOn(moduleRef.get(DjinniAdapter), 'fetchJobs').mockResolvedValue([]);

      const jobicoFetch = vi
        .spyOn(moduleRef.get(JobicoAdapter), 'fetchJobs')
        .mockResolvedValue([]);

      const result = await service.execute({
        sources: [D, J],
        trigger: 'MANUAL',
      });

      expect(result.status).toBe('PARTIAL');

      expect(result.sourceResults[1]).toMatchObject({
        source: J,
        status: 'SKIPPED',
        skipReason: 'DISABLED',
      });

      expect(jobicoFetch).not.toHaveBeenCalled();

      expect(result.counts.sources).toEqual({
        requested: 2,
        success: 1,
        partial: 0,
        failed: 0,
        skipped: 1,
      });
    });

    it('returns SKIPPED when all sources are skipped', async () => {
      const jobicoFetch = vi
        .spyOn(moduleRef.get(JobicoAdapter), 'fetchJobs')
        .mockResolvedValue([]);

      const result = await service.execute({
        sources: [J, JobSource.WORK_UA, JobSource.ROBOTA_UA],
        trigger: 'MANUAL',
      });

      expect(result.status).toBe('SKIPPED');

      expect(result.counts.sources).toEqual({
        requested: 3,
        success: 0,
        partial: 0,
        failed: 0,
        skipped: 3,
      });

      expect(result.counts.jobs.sourcesWithoutFetchCount).toBe(3);

      expect(jobicoFetch).not.toHaveBeenCalled();
    });

    it('returns FAILED when no executed source succeeds', async () => {
      vi.spyOn(moduleRef.get(DjinniAdapter), 'fetchJobs').mockRejectedValue(
        new Error('Djinni failed'),
      );

      vi.spyOn(moduleRef.get(DouAdapter), 'fetchJobs').mockRejectedValue(
        new Error('DOU failed'),
      );

      const result = await service.execute({
        sources: [D, O, J],
        trigger: 'GITHUB_ACTIONS',
      });

      expect(result.status).toBe('FAILED');

      expect(result.trigger).toBe('GITHUB_ACTIONS');

      expect(result.counts.sources).toEqual({
        requested: 3,
        success: 0,
        partial: 0,
        failed: 2,
        skipped: 1,
      });

      expect(result.counts.jobs).toEqual({
        knownFetched: 0,
        sourcesWithoutFetchCount: 3,
        normalized: 0,
        rejected: 0,
        duplicates: 0,
      });
    });

    it('handles an empty source selection', async () => {
      const executeSpy = vi.spyOn(sourceExecutor, 'executeSource');

      const result = await service.execute({
        sources: [],
        trigger: 'MANUAL',
      });

      expect(result.status).toBe('SKIPPED');

      expect(result.sources).toEqual([]);
      expect(result.sourceResults).toEqual([]);

      expect(result.counts.sources.requested).toBe(0);

      expect(executeSpy).not.toHaveBeenCalled();
    });

    it('isolates unexpected execution errors', async () => {
      vi.spyOn(sourceExecutor, 'executeSource').mockRejectedValueOnce(
        new Error('Unexpected execution error'),
      );

      const douFetch = vi
        .spyOn(moduleRef.get(DouAdapter), 'fetchJobs')
        .mockResolvedValue([]);

      const result = await service.execute({
        sources: [D, O],
        trigger: 'MANUAL',
      });

      expect(result.status).toBe('PARTIAL');

      expect(result.sourceResults[0]).toMatchObject({
        source: D,
        status: 'FAILED',

        counts: {
          fetched: null,
          normalized: 0,
          rejected: 0,
          duplicates: 0,
        },

        issues: [
          {
            stage: 'EXECUTE',
            code: 'EXECUTION_FAILED',
            message: 'Unexpected execution error',
          },
        ],
      });

      expect(result.sourceResults[1].status).toBe('SUCCESS');

      expect(douFetch).toHaveBeenCalledTimes(1);
    });

    it('aggregates jobs without cross-source deduplication', async () => {
      vi.spyOn(sourceExecutor, 'executeSource').mockImplementation((source) =>
        executeSourceAdapter({
          source,

          fetchJobs: async () => (source === D ? ['1', 'invalid', '1'] : ['1']),

          normalizeJob: (externalId) => {
            if (externalId === 'invalid') {
              throw new Error('Invalid vacancy');
            }

            return normalizedJobSchema.parse({
              source,
              externalId,

              title: 'Junior Developer',
              company: 'Example Company',
              description: 'React development',

              url: `https://example.com/jobs/${externalId}/`,
            });
          },
        }),
      );

      const result = await service.execute({
        sources: [D, O],
        trigger: 'MANUAL',
      });

      expect(result.status).toBe('PARTIAL');

      expect(result.counts.sources).toEqual({
        requested: 2,
        success: 1,
        partial: 1,
        failed: 0,
        skipped: 0,
      });

      expect(result.counts.jobs).toEqual({
        knownFetched: 4,
        sourcesWithoutFetchCount: 0,
        normalized: 2,
        rejected: 1,
        duplicates: 1,
      });

      const jobs = result.sourceResults.flatMap((item) => item.jobs);

      expect(jobs).toHaveLength(2);

      expect(
        jobs.map((job) => ({
          source: job.source,
          externalId: job.externalId,
        })),
      ).toEqual([
        {
          source: D,
          externalId: '1',
        },
        {
          source: O,
          externalId: '1',
        },
      ]);

      const counts = result.counts.jobs;

      expect(counts.knownFetched).toBe(
        counts.normalized + counts.rejected + counts.duplicates,
      );
    });

    it('isolates invalid execution results', async () => {
      vi.spyOn(sourceExecutor, 'executeSource').mockResolvedValueOnce({
        source: D,
        status: 'SUCCESS',

        startedAt: '2026-12-07T12:00:00.000Z',
        finishedAt: '2026-12-07T12:00:01.000Z',
        durationMs: 1000,

        counts: {
          fetched: 10,
          normalized: 0,
          rejected: 0,
          duplicates: 0,
        },

        jobs: [],
        issues: [],
      });

      const douFetch = vi
        .spyOn(moduleRef.get(DouAdapter), 'fetchJobs')
        .mockResolvedValue([]);

      const result = await service.execute({
        sources: [D, O],
        trigger: 'MANUAL',
      });

      expect(result.status).toBe('PARTIAL');

      expect(result.sourceResults[0]).toMatchObject({
        source: D,
        status: 'FAILED',

        counts: {
          fetched: null,
          normalized: 0,
          rejected: 0,
          duplicates: 0,
        },

        jobs: [],

        issues: [
          {
            stage: 'EXECUTE',
            code: 'RESULT_INVARIANT_VIOLATION',
            message: 'Fetched count does not match job counters',
          },
        ],
      });

      expect(result.sourceResults[1].status).toBe('SUCCESS');

      expect(douFetch).toHaveBeenCalledTimes(1);
    });

    it('emits correlated structured execution logs', async () => {
      const logSpy = vi
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => undefined);

      vi.spyOn(moduleRef.get(DjinniAdapter), 'fetchJobs').mockResolvedValue([]);

      const result = await service.execute({
        sources: [D],
        trigger: 'MANUAL',
      });

      const started = logSpy.mock.calls
        .map(([payload]) => payload)
        .find((payload) => payload?.event === 'scrape.started');

      expect(started).toBeDefined();

      expect(started.runId).toEqual(expect.any(String));

      expect(logSpy).toHaveBeenCalledWith({
        event: 'scrape.source.finished',
        runId: started.runId,

        source: D,
        status: 'SUCCESS',

        durationMs: expect.any(Number),

        counts: {
          fetched: 0,
          normalized: 0,
          rejected: 0,
          duplicates: 0,
        },

        issueCodes: [],
      });

      expect(logSpy).toHaveBeenCalledWith({
        event: 'scrape.finished',
        runId: started.runId,

        trigger: 'MANUAL',
        status: 'SUCCESS',

        durationMs: expect.any(Number),

        counts: result.counts,
      });
    });
  });

  describe('Overlapping execution protection', () => {
    const D = JobSource.DJINNI;
    const O = JobSource.DOU;

    function holdDjinniFetch() {
      let release!: () => void;

      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });

      const fetchSpy = vi
        .spyOn(moduleRef.get(DjinniAdapter), 'fetchJobs')
        .mockResolvedValue([])
        .mockImplementationOnce(async () => {
          await gate;

          return [];
        });

      return {
        release,
        fetchSpy,
      };
    }

    it('renews serially at the latest cadence and drains a renewal before completion', async () => {
      vi.useFakeTimers();
      const { release } = holdDjinniFetch();
      let confirm!: () => void;
      const pending = new Promise<void>((resolve) => {
        confirm = resolve;
      });
      api.heartbeat.mockImplementation(async (runId) => {
        if (api.heartbeat.mock.calls.length === 2) await pending;
        return {
          runId,
          leaseExpiresAt: new Date(Date.now() + 300_000).toISOString(),
          heartbeatIntervalSeconds: 10,
        };
      });
      const active = service.executeSource(D);
      await vi.advanceTimersByTimeAsync(59_999);
      expect(api.heartbeat).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      const { runId } = await api.acquire.mock.results[0].value;
      const { leaseToken } = api.acquire.mock.calls[0][0];
      expect(api.heartbeat).toHaveBeenCalledWith(runId, { leaseToken });
      await vi.advanceTimersByTimeAsync(9_999);
      expect(api.heartbeat).toHaveBeenCalledOnce();
      await vi.advanceTimersByTimeAsync(1);
      expect(api.heartbeat).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(90_000);
      expect(api.heartbeat).toHaveBeenCalledTimes(2);
      release();
      await vi.advanceTimersByTimeAsync(0);
      expect(api.complete).not.toHaveBeenCalled();
      expect((await service.executeSource(O)).status).toBe('SKIPPED');
      confirm();
      expect((await active).status).toBe('SUCCESS');
      expect(api.complete).toHaveBeenCalledOnce();
      expect(vi.getTimerCount()).toBe(0);
    });

    it('discards a stale result after a rejected heartbeat and stops renewing', async () => {
      vi.useFakeTimers();
      const { release } = holdDjinniFetch();
      api.heartbeat.mockRejectedValueOnce(
        new BackendApiError({
          kind: 'HTTP',
          status: 409,
          code: 'LEASE_INACTIVE',
        }),
      );
      const active = service.executeSource(D);
      await vi.advanceTimersByTimeAsync(180_000);
      expect(api.heartbeat).toHaveBeenCalledOnce();
      release();
      expect(await active).toMatchObject({ status: 'FAILED', jobs: [] });
      expect(api.complete).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
      expect((await service.executeSource(D)).status).toBe('SUCCESS');
      expect(vi.getTimerCount()).toBe(0);
    });

    it('skips overlapping multi-source runs', async () => {
      const { release, fetchSpy } = holdDjinniFetch();

      const first = service.execute({
        sources: [D],
        trigger: 'LOCAL',
      });

      try {
        await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledOnce());
        const second = await service.execute({
          sources: [D, D],
          trigger: 'MANUAL',
        });

        expect(second.status).toBe('SKIPPED');
        expect(second.sources).toEqual([D]);

        expect(second.sourceResults).toMatchObject([
          {
            source: D,
            status: 'SKIPPED',
            skipReason: 'OVERLAPPING_RUN',
            jobs: [],
            issues: [],
          },
        ]);

        expect(second.counts).toEqual({
          sources: {
            requested: 1,
            success: 0,
            partial: 0,
            failed: 0,
            skipped: 1,
          },

          jobs: {
            knownFetched: 0,
            sourcesWithoutFetchCount: 1,
            normalized: 0,
            rejected: 0,
            duplicates: 0,
          },
        });

        // The skipped run must not release
        // the first execution's lock.

        const third = await service.execute({
          sources: [D],
          trigger: 'GITHUB_ACTIONS',
        });

        expect(third.status).toBe('SKIPPED');

        expect(third.sourceResults[0]).toMatchObject({
          skipReason: 'OVERLAPPING_RUN',
        });

        expect(fetchSpy).toHaveBeenCalledTimes(1);
      } finally {
        release();

        await first;
      }

      expect((await first).status).toBe('SUCCESS');

      const next = await service.execute({
        sources: [D],
        trigger: 'MANUAL',
      });

      expect(next.status).toBe('SUCCESS');

      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    it('blocks single-source execution during a multi-source run', async () => {
      const { release, fetchSpy } = holdDjinniFetch();

      const douFetch = vi
        .spyOn(moduleRef.get(DouAdapter), 'fetchJobs')
        .mockResolvedValue([]);

      const first = service.execute({
        sources: [D, O],
        trigger: 'LOCAL',
      });

      try {
        await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledOnce());
        const competing = await service.executeSource(O);

        expect(competing).toMatchObject({
          source: O,
          status: 'SKIPPED',
          skipReason: 'OVERLAPPING_RUN',
        });

        expect(douFetch).not.toHaveBeenCalled();

        expect(fetchSpy).toHaveBeenCalledTimes(1);
      } finally {
        release();

        await first;
      }

      const result = await first;

      expect(result.status).toBe('SUCCESS');

      expect(douFetch).toHaveBeenCalledTimes(1);
    });

    it('blocks multi-source execution during a single-source run', async () => {
      const { release, fetchSpy } = holdDjinniFetch();

      const douFetch = vi
        .spyOn(moduleRef.get(DouAdapter), 'fetchJobs')
        .mockResolvedValue([]);

      const first = service.executeSource(D);

      try {
        await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledOnce());
        const competing = await service.execute({
          sources: [D, O],
          trigger: 'MANUAL',
        });

        expect(competing.status).toBe('SKIPPED');

        expect(competing.sourceResults).toMatchObject([
          {
            source: D,
            status: 'SKIPPED',
            skipReason: 'OVERLAPPING_RUN',
          },
          {
            source: O,
            status: 'SKIPPED',
            skipReason: 'OVERLAPPING_RUN',
          },
        ]);

        expect(fetchSpy).toHaveBeenCalledTimes(1);

        expect(douFetch).not.toHaveBeenCalled();
      } finally {
        release();

        await first;
      }

      expect((await first).status).toBe('SUCCESS');

      const next = await service.execute({
        sources: [O],
        trigger: 'MANUAL',
      });

      expect(next.status).toBe('SUCCESS');

      expect(douFetch).toHaveBeenCalledTimes(1);
    });

    it('blocks overlapping single-source executions', async () => {
      const { release, fetchSpy } = holdDjinniFetch();

      const first = service.executeSource(D);

      try {
        await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledOnce());
        const competing = await service.executeSource(D);

        expect(competing).toMatchObject({
          source: D,
          status: 'SKIPPED',
          skipReason: 'OVERLAPPING_RUN',

          counts: {
            fetched: null,
            normalized: 0,
            rejected: 0,
            duplicates: 0,
          },

          jobs: [],
          issues: [],
        });

        expect(fetchSpy).toHaveBeenCalledTimes(1);
      } finally {
        release();

        await first;
      }

      expect((await first).status).toBe('SUCCESS');

      const next = await service.executeSource(D);

      expect(next.status).toBe('SUCCESS');

      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    it('releases the lock after an unexpected orchestration exception', async () => {
      const fetchSpy = vi
        .spyOn(moduleRef.get(DjinniAdapter), 'fetchJobs')
        .mockResolvedValue([]);

      vi.spyOn(Logger.prototype, 'log').mockImplementationOnce(() => {
        throw new Error('Logger failed');
      });

      await expect(
        service.execute({
          sources: [D],
          trigger: 'MANUAL',
        }),
      ).rejects.toThrow('Logger failed');

      expect(fetchSpy).not.toHaveBeenCalled();

      const next = await service.execute({
        sources: [D],
        trigger: 'MANUAL',
      });

      expect(next.status).toBe('SUCCESS');

      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it('validates direct execution results and releases the lock after failure', async () => {
      const fetchSpy = vi
        .spyOn(moduleRef.get(DjinniAdapter), 'fetchJobs')
        .mockResolvedValue([]);

      vi.spyOn(sourceExecutor, 'executeSource').mockResolvedValueOnce({
        source: D,
        status: 'SUCCESS',

        startedAt: '2026-12-07T12:00:00.000Z',
        finishedAt: '2026-12-07T12:00:01.000Z',
        durationMs: 1000,

        counts: {
          fetched: 5,
          normalized: 0,
          rejected: 0,
          duplicates: 0,
        },

        jobs: [],
        issues: [],
      });

      const first = await service.executeSource(D);

      expect(first.status).toBe('FAILED');

      expect(first.issues).toEqual([
        {
          stage: 'EXECUTE',
          code: 'RESULT_INVARIANT_VIOLATION',
          message: 'Fetched count does not match job counters',
        },
      ]);

      const next = await service.executeSource(D);

      expect(next.status).toBe('SUCCESS');

      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });
  });
});
