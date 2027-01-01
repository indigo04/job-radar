import type { Destination } from '../../notifications/notification-queue.js';
import { Logger } from '@nestjs/common';
import type { ScrapeMetrics } from '../ingestion/scrape-metrics.js';
import { ConfigService } from '@nestjs/config';
import { describe, it, expect, vi } from 'vitest';
import { Prisma } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { readDatabaseTime } from './database-time.js';
import { LeaseConfigService } from './lease-config.service.js';
import { hashLeaseToken } from './lease-token.js';
import { ScrapeRunLeaseService } from './scrape-run-lease.service.js';
import { TransactionalIngestionService } from '../ingestion/transactional-ingestion.service.js';
import { JobIngestionPersistenceService } from '../ingestion/job-ingestion-persistence.service.js';
import { JobPersistenceService } from '../ingestion/job-persistence.service.js';
import { SkillPersistenceService } from '../ingestion/skill-persistence.service.js';
import { hashCompletionResult } from '../ingestion/completion-hash.js';
import {
  completeScrapeRunSchema,
  type CompleteScrapeRunInput,
} from '../schemas/scrape-run.schema.js';

const now = new Date('2026-12-01T12:00:00Z');
const later = (seconds: number) => new Date(now.getTime() + seconds * 1000);
const source = { id: 's', name: 'DOU', isEnabled: true } as const;
const input = {
  source: 'DOU',
  requestId: 'req',
  trigger: 'MANUAL',
  leaseToken: 'a'.repeat(64),
} as const;
const run = {
  id: 'r',
  requestId: 'req',
  sourceId: 's',
  trigger: input.trigger,
  status: 'RUNNING',
  leaseTokenHash: hashLeaseToken(input.leaseToken),
  startedAt: later(-10),
  leaseExpiresAt: later(60),
  completionHash: null,
};
const completion: CompleteScrapeRunInput = {
  leaseToken: input.leaseToken,
  result: {
    source: 'DOU',
    status: 'SUCCESS',
    startedAt: later(-1).toISOString(),
    finishedAt: now.toISOString(),
    durationMs: 1000,
    counts: { fetched: 0, normalized: 0, rejected: 0, duplicates: 0 },
    jobs: [],
    issues: [],
  },
};
const partial = completeScrapeRunSchema.parse({
  ...completion,
  result: {
    ...completion.result,
    status: 'PARTIAL',
    jobs: [
      {
        externalId: '1',
        source: 'DOU',
        title: 'Dev',
        company: 'Test',
        description: 'Role',
        url: 'https://example.org',
        category: 'BACKEND',
        seniority: 'JUNIOR',
        workFormat: 'REMOTE',
        employmentType: 'FULL_TIME',
        englishLevel: 'B1',
        skills: ['SQL'],
      },
    ],
    counts: { fetched: 2, normalized: 1, rejected: 1, duplicates: 0 },
    issues: [
      {
        stage: 'NORMALIZE',
        code: 'NORMALIZATION_FAILED',
        message: 'invalid',
        rawIndex: 1,
      },
    ],
  },
});
const digest = hashCompletionResult(completion.result);
const completed = {
  ...run,
  status: 'SUCCESS',
  completionHash: digest,
  finishedAt: now,
  durationMs: 1000,
  jobsFetched: 0,
  jobsNormalized: 0,
  jobsRejected: 0,
  jobsDuplicates: 0,
  jobsFound: 0,
  jobsCreated: 0,
  jobsUpdated: 0,
  jobsSkipped: 0,
};

// Script row locks and PostgreSQL clock reads independently of the host clock.
function fixture(
  row: unknown = run,
  locked: unknown[] = [source],
  metrics?: ScrapeMetrics,
  targets: Destination[] = [],
) {
  const tx = {
    $queryRaw: vi
      .fn()
      .mockResolvedValueOnce(locked)
      .mockResolvedValue([{ now }]),
    scrapeRun: {
      findUnique: vi.fn().mockResolvedValue(row),
      findFirst: vi.fn().mockResolvedValue(null),
      update: vi
        .fn()
        .mockImplementation(async ({ data }) => ({ ...run, ...data })),
      create: vi.fn().mockResolvedValue(run),
    },
    job: { findMany: vi.fn().mockResolvedValue([{ externalId: '42' }]) },
    source: { update: vi.fn() },
    scraperMonitor: { update: vi.fn() },
    notification: { create: vi.fn() },
  };
  const transaction = vi.fn(
    async (work: (client: typeof tx) => Promise<unknown>) => work(tx),
  );
  const db = { $transaction: transaction } as unknown as PrismaService;
  const config = new LeaseConfigService(
    new ConfigService<Record<string | symbol, unknown>>({
      SCRAPE_LEASE_TTL_SECONDS: '300',
      SCRAPE_LEASE_HEARTBEAT_SECONDS: '60',
      SCRAPE_LEASE_MAX_LIFETIME_SECONDS: '1800',
    }),
  );
  const persistence = new JobIngestionPersistenceService(
    new JobPersistenceService(),
    new SkillPersistenceService(),
    { scoreObserved: vi.fn() },
    { enqueue: vi.fn() },
  );
  const persist = vi.spyOn(persistence, 'persist');
  const wake = vi.fn();
  const queue = { targets };
  const leases = new ScrapeRunLeaseService(db, config, { wake }, queue);
  const ingestion = new TransactionalIngestionService(
    db,
    config,
    persistence,
    { wake },
    queue,
    metrics,
  );
  return {
    tx,
    transaction,
    wake,
    persist,
    leases,
    acquire: () => leases.acquire(input),
    heartbeat: () => leases.heartbeat('r', input),
    complete: (payload = completion) => ingestion.complete('r', payload),
  };
}
const rejectsWith = (code: string) => ({ response: { code } });

describe('Database clock and source lease', () => {
  it.each(
    [[], [{ now }, { now }], [{ now: 0 }], [{ now: new Date(NaN) }]].map(
      (rows) => ({ rows }),
    ),
  )('rejects invalid clock rows $rows', async ({ rows }) => {
    await expect(
      readDatabaseTime({ $queryRaw: vi.fn().mockResolvedValue(rows) }),
    ).rejects.toThrow('Invalid PostgreSQL clock');
  });
  it.each([
    ['LOCAL', 'ROBOTA_UA'],
    ['GITHUB_ACTIONS', 'ROBOTA_UA'],
    ['LOCAL', 'WEB3_CAREER'],
    ['GITHUB_ACTIONS', 'WEB3_CAREER'],
  ] as const)(
    'scopes recent IDs to the original start for %s on %s',
    async (trigger, source) => {
      const active = { ...run, trigger };
      for (const row of [null, active]) {
        const { tx, leases } = fixture(row);
        tx.scrapeRun.create.mockResolvedValue(active);
        const lease = await leases.acquire({
          ...input,
          source,
          trigger,
        });
        expect(lease.recentExternalIds).toEqual(['42']);
        expect(tx.job.findMany).toHaveBeenCalledWith({
          where: {
            sourceId: 's',
            isActive: true,
            lastSeenAt: { gt: later(-21610) },
          },
          select: { externalId: true },
          orderBy: { externalId: 'asc' },
          take: 5000,
        });
      }
    },
  );
  it.each(['ROBOTA_UA', 'WEB3_CAREER'] as const)(
    'forces a complete manual %s refresh',
    async (source) => {
      const { tx, leases } = fixture();
      expect(await leases.acquire({ ...input, source })).not.toHaveProperty(
        'recentExternalIds',
      );
      expect(tx.job.findMany).not.toHaveBeenCalled();
    },
  );
  it('acquires a new lease after closing the expired owner', async () => {
    const { tx, acquire } = fixture(null);
    tx.scrapeRun.findFirst.mockResolvedValue({ ...run, leaseExpiresAt: now });
    await expect(acquire()).resolves.toMatchObject({
      runId: 'r',
      replayed: false,
      heartbeatIntervalSeconds: 60,
    });
    expect(tx.scrapeRun.update).toHaveBeenCalledWith({
      where: { id: 'r' },
      data: expect.objectContaining({
        status: 'FAILED',
        leaseExpiresAt: null,
        finishedAt: now,
      }),
    });
    expect(tx.scrapeRun.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        leaseExpiresAt: later(300),
        leaseTokenHash: run.leaseTokenHash,
      }),
    });
    expect(tx.source.update).toHaveBeenCalledWith({
      where: { id: 's' },
      data: { lastAttemptAt: now },
    });
  });
  it('retries a unique constraint race once and replays the committed lease', async () => {
    const { transaction, acquire, tx } = fixture();
    transaction.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('duplicate', {
        code: 'P2002',
        clientVersion: '7',
      }),
    );
    await expect(acquire()).resolves.toMatchObject({
      replayed: true,
      leaseExpiresAt: later(60).toISOString(),
    });
    expect(transaction).toHaveBeenCalledTimes(2);
    expect(tx.scrapeRun.create).not.toHaveBeenCalled();
  });
  it('propagates unrelated Prisma failures', async () => {
    const { transaction, acquire } = fixture();
    const error = new Prisma.PrismaClientKnownRequestError('timeout', {
      code: 'P2024',
      clientVersion: '7',
    });
    transaction.mockRejectedValueOnce(error);
    await expect(acquire()).rejects.toBe(error);
    expect(transaction).toHaveBeenCalledTimes(1);
  });
  it.each([
    [{ sourceId: 'other' }, 'ACQUIRE_REQUEST_CONFLICT'],
    [{ trigger: 'LOCAL' }, 'ACQUIRE_REQUEST_CONFLICT'],
    [{ leaseTokenHash: 'bad' }, 'ACQUIRE_REQUEST_CONFLICT'],
    [{ startedAt: later(1) }, 'DATABASE_CLOCK_CONFLICT'],
    [{ status: 'SUCCESS' }, 'ACQUIRE_REQUEST_INACTIVE'],
    [{ leaseExpiresAt: now }, 'ACQUIRE_REQUEST_INACTIVE'],
  ] as const)('rejects a conflicting replay %o', async (patch, code) => {
    await expect(fixture({ ...run, ...patch }).acquire()).rejects.toMatchObject(
      rejectsWith(code),
    );
  });
  it('rejects missing or disabled sources and invalid creation results', async () => {
    await expect(fixture(null, []).acquire()).rejects.toMatchObject(
      rejectsWith('SOURCE_NOT_FOUND'),
    );
    await expect(
      fixture(null, [{ ...source, isEnabled: false }]).acquire(),
    ).rejects.toMatchObject(rejectsWith('SOURCE_DISABLED'));
    const { tx, acquire } = fixture(null);
    tx.scrapeRun.create.mockResolvedValue({ ...run, leaseExpiresAt: null });
    await expect(acquire()).rejects.toThrow(
      'Active run has no lease expiration',
    );
  });
  it.each([
    [run, 'SOURCE_ALREADY_RUNNING'],
    [{ ...run, startedAt: later(1) }, 'DATABASE_CLOCK_CONFLICT'],
  ] as const)('refuses an overlapping owner %o', async (active, code) => {
    const { tx, acquire } = fixture(null);
    tx.scrapeRun.findFirst.mockResolvedValue(active);
    await expect(acquire()).rejects.toMatchObject(rejectsWith(code));
    expect(tx.scrapeRun.create).not.toHaveBeenCalled();
  });
  it('renews using database time and rejects a terminal heartbeat', async () => {
    const { tx, heartbeat } = fixture();
    await expect(heartbeat()).resolves.toEqual({
      runId: 'r',
      leaseExpiresAt: later(300).toISOString(),
      heartbeatIntervalSeconds: 60,
    });
    expect(tx.scrapeRun.update).toHaveBeenCalledWith({
      where: { id: 'r' },
      data: { leaseExpiresAt: later(300) },
    });
    await expect(fixture(completed).heartbeat()).rejects.toMatchObject(
      rejectsWith('LEASE_INACTIVE'),
    );
  });
});
describe.each(['heartbeat', 'complete'] as const)(
  '%s ownership checks',
  (operation) => {
    it.each([
      [null, [source], 'SCRAPE_RUN_NOT_FOUND'],
      [run, [], 'SCRAPE_RUN_NOT_FOUND'],
      [{ ...run, sourceId: 'other' }, [source], 'SCRAPE_RUN_NOT_FOUND'],
      [{ ...run, leaseTokenHash: 'bad' }, [source], 'LEASE_TOKEN_INVALID'],
      [{ ...run, startedAt: later(1) }, [source], 'DATABASE_CLOCK_CONFLICT'],
      [{ ...run, leaseExpiresAt: now }, [source], 'LEASE_EXPIRED'],
      [run, [{ ...source, isEnabled: false }], 'SOURCE_DISABLED'],
    ] as const)('rejects %s with %s (%s)', async (row, locked, code) => {
      const f = fixture(row, [...locked]);
      await expect(f[operation]()).rejects.toMatchObject(rejectsWith(code));
      expect(f.persist).not.toHaveBeenCalled();
      if (code === 'LEASE_EXPIRED' || code === 'SOURCE_DISABLED') {
        expect(f.tx.scrapeRun.update).toHaveBeenCalledWith({
          where: { id: 'r' },
          data: expect.objectContaining({
            status: 'FAILED',
            leaseExpiresAt: null,
            finishedAt: now,
          }),
        });
      } else expect(f.tx.scrapeRun.update).not.toHaveBeenCalled();
    });
  },
);
describe('Transactional completion', () => {
  it('records a successful empty snapshot once and replays it even after disabling the source', async () => {
    const f = fixture();
    const result = await f.complete();
    expect(result).toMatchObject({
      source: 'DOU',
      status: 'SUCCESS',
      counts: completion.result.counts,
      replayed: false,
    });
    expect(f.tx.source.update).toHaveBeenCalledWith({
      where: { id: 's' },
      data: { lastSuccessAt: now },
    });
    const replay = fixture(completed, [{ ...source, isEnabled: false }]);
    await expect(replay.complete()).resolves.toEqual({
      ...result,
      replayed: true,
    });
    expect(replay.persist).not.toHaveBeenCalled();
    expect(replay.tx.source.update).not.toHaveBeenCalled();
  });
  it('stores optional issue fields and leaves lastSuccessAt unchanged on failure', async () => {
    const issues = [
      {
        stage: 'NORMALIZE',
        code: 'NORMALIZATION_FAILED',
        message: 'invalid',
        rawIndex: 0,
      },
      {
        stage: 'FETCH',
        code: 'HTTP_ERROR',
        message: 'offline',
        httpStatus: 503,
      },
    ] as const;
    for (const issue of issues) {
      const f = fixture();
      const fetched = issue.stage === 'FETCH' ? null : 1;
      const counts = {
        ...completion.result.counts,
        fetched,
        rejected: fetched === null ? 0 : 1,
      };
      await expect(
        f.complete({
          ...completion,
          result: {
            ...completion.result,
            status: 'FAILED',
            counts,
            issues: [issue],
          },
        }),
      ).resolves.toMatchObject({ status: 'FAILED', counts });
      expect(f.tx.scrapeRun.update).toHaveBeenLastCalledWith({
        where: { id: 'r' },
        data: expect.objectContaining({
          issues: [issue],
          errorMessage: 'Scraper execution failed',
        }),
      });
      expect(f.tx.source.update).not.toHaveBeenCalled();
    }
  });
  it('checks the source and digest before replay', async () => {
    await expect(
      fixture().complete({
        ...completion,
        result: { ...completion.result, source: 'DJINNI' },
      }),
    ).rejects.toMatchObject(rejectsWith('COMPLETION_SOURCE_MISMATCH'));
    await expect(
      fixture({ ...completed, completionHash: null }).complete(),
    ).rejects.toMatchObject(rejectsWith('LEASE_INACTIVE'));
    await expect(
      fixture({ ...completed, completionHash: 'other' }).complete(),
    ).rejects.toMatchObject(rejectsWith('COMPLETION_CONFLICT'));
  });
  it.each([
    { finishedAt: null },
    { durationMs: null },
    { status: 'SKIPPED' },
    { completionHash: null },
  ])('refuses corrupted persisted state %o', async (patch) => {
    const f = fixture();
    f.tx.scrapeRun.update.mockResolvedValue({ ...completed, ...patch });
    await expect(f.complete()).rejects.toThrow(
      'Invalid completed scrape run state',
    );
  });
  it('persists accepted jobs without advancing lastSuccessAt for a partial result', async () => {
    const f = fixture();
    const payload = partial;
    const persistence = {
      jobsFound: 1,
      jobsCreated: 1,
      jobsUpdated: 0,
      jobsSkipped: 0,
    };
    f.persist.mockResolvedValue(persistence);
    await expect(f.complete(payload)).resolves.toMatchObject({
      status: 'PARTIAL',
      counts: payload.result.counts,
      persistence,
    });
    expect(f.persist).toHaveBeenCalledWith(
      f.tx,
      expect.objectContaining({ id: source.id }),
      payload.result.jobs,
      now,
    );
    expect(f.tx.source.update).not.toHaveBeenCalled();
  });
  it('rejects discrepancies in persistence totals', async () => {
    const mismatch = fixture();
    mismatch.persist.mockResolvedValue({
      jobsFound: 1,
      jobsCreated: 1,
      jobsUpdated: 0,
      jobsSkipped: 0,
    });
    await expect(mismatch.complete()).rejects.toThrow('Persistence count');
  });
  it.each([
    [later(-1), 'DATABASE_CLOCK_CONFLICT'],
    [later(60), 'LEASE_EXPIRED'],
  ] as const)(
    'aborts before committing when the clock moves to %s',
    async (finish, code) => {
      const f = fixture();
      f.tx.$queryRaw
        .mockResolvedValueOnce([{ now }])
        .mockResolvedValueOnce([{ now: finish }]);
      await expect(f.complete()).rejects.toMatchObject(rejectsWith(code));
      expect(f.persist).toHaveBeenCalledOnce();
      expect(f.tx.scrapeRun.update).not.toHaveBeenCalled();
    },
  );
});

describe('backend collection metrics', () => {
  it('reports committed counters only once across retries and skips rollbacks', async () => {
    const events: unknown[] = [];
    const metrics = {
      counter: (name: string) => ({
        increment: (value: unknown) => events.push([name, value]),
      }),
      summary: (name: string) => ({
        observe: (value: number) => events.push([name, value]),
      }),
    } as unknown as ScrapeMetrics;
    const aborted = fixture(run, [source], metrics);
    aborted.transaction.mockRejectedValueOnce(new Error('rollback'));
    await expect(aborted.complete()).rejects.toThrow('rollback');
    expect(aborted.wake).not.toHaveBeenCalled();
    expect(events).toEqual([]);
    const first = fixture(run, [source], metrics);
    first.tx.scrapeRun.update.mockResolvedValueOnce({
      ...completed,
      jobsNormalized: 3,
      jobsRejected: 1,
      jobsCreated: 2,
      status: 'PARTIAL',
    });
    await first.complete();
    expect(first.wake).toHaveBeenCalledOnce();
    const replay = fixture(completed, [source], metrics);
    await replay.complete();
    expect(replay.wake).not.toHaveBeenCalled();
    const unchanged = fixture(run, [source]);
    unchanged.tx.scrapeRun.update.mockResolvedValueOnce({
      ...completed,
      jobsCreated: 0,
    });
    await unchanged.complete();
    expect(unchanged.wake).not.toHaveBeenCalled();
    const renewed = fixture(run, [source]);
    renewed.tx.scrapeRun.update.mockResolvedValueOnce({
      ...completed,
      jobsCreated: 0,
      jobsUpdated: 1,
    });
    await renewed.complete();
    expect(renewed.wake).toHaveBeenCalledOnce();
    expect(events).toEqual([
      ['scrape_sources', { source: 'DOU', status: 'PARTIAL' }],
      ['scrape_duration_ms', 1000],
      ['scrape_normalized', 3],
      ['scrape_rejected', 1],
      ['scrape_created', 2],
    ]);
  });

  it('returns a committed receipt when the collector fails', async () => {
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => {});
    try {
      const metrics = {
        counter: () => {
          throw new Error('private');
        },
        summary: vi.fn(),
      };
      await expect(
        fixture(run, [source], metrics).complete(),
      ).resolves.toMatchObject({ replayed: false });
      expect(warn).toHaveBeenCalledWith(
        'Could not record collection metrics',
        'TransactionalIngestionService',
      );
    } finally {
      warn.mockRestore();
    }
  });
});

describe('source incident transitions under the lease lock', () => {
  const telegram: Destination[] = [
    { channel: 'TELEGRAM', recipient: '12345', token: '1:test' },
    {
      channel: 'EMAIL',
      recipient: 'owner@example.org',
      from: 'alerts@example.org',
      key: 'test',
    },
  ];
  const healthy = {
    ...source,
    failureSince: null,
    failureCount: 0,
    lastSuccessAt: later(-3600),
  };
  const warning = { ...healthy, failureSince: later(-1200), failureCount: 2 };
  const incident = { ...warning, failureCount: 3 };
  const failed: CompleteScrapeRunInput = {
    ...completion,
    result: {
      ...completion.result,
      status: 'FAILED',
      counts: { ...completion.result.counts, fetched: null },
      issues: [
        {
          stage: 'FETCH',
          code: 'HTTP_ERROR',
          httpStatus: 503,
          message: 'sensitive provider URL',
        },
      ],
    },
  };
  it('keeps a transient failure, a quiet recovery and an ongoing outage silent', async () => {
    for (const [state, outcome, expected] of [
      [healthy, failed, 1],
      [warning, completion, 0],
      [incident, failed, 4],
    ] as const) {
      const f = fixture(run, [state], undefined, telegram);
      await f.complete(outcome);
      expect(f.tx.source.update).toHaveBeenCalledWith({
        where: { id: source.id },
        data: {
          failureCount: expected,
          failureSince: expected ? (state.failureSince ?? now) : null,
        },
      });
      expect(f.tx.notification.create).not.toHaveBeenCalled();
      expect(f.wake).not.toHaveBeenCalled();
    }
  });
  it('reports the threshold crossing once without provider text or vacancy data', async () => {
    const f = fixture(run, [warning], undefined, telegram);
    await f.complete(failed);
    expect(f.wake).toHaveBeenCalledOnce();
    expect(f.tx.notification.create).toHaveBeenCalledOnce();
    const { data } = f.tx.notification.create.mock.calls[0][0];
    expect(data).toMatchObject({
      sourceRunId: run.id,
      channel: 'TELEGRAM',
      recipient: '12345',
    });
    expect(data.body).toContain('DOU');
    expect(data.body).toContain('HTTP_ERROR · HTTP 503');
    expect(data.body).toContain('Останній успіх');
    expect(data.body).not.toContain('sensitive');
    expect(data).not.toHaveProperty('jobId');
    const replay = fixture(
      {
        ...completed,
        status: 'FAILED',
        completionHash: hashCompletionResult(failed.result),
      },
      [incident],
      undefined,
      telegram,
    );
    expect((await replay.complete(failed)).replayed).toBe(true);
    expect(replay.tx.source.update).not.toHaveBeenCalled();
    expect(replay.tx.notification.create).not.toHaveBeenCalled();
    expect(replay.wake).not.toHaveBeenCalled();
  });
  it('reports a partial collection separately and never treats it as recovery', async () => {
    const f = fixture(
      run,
      [{ ...warning, lastSuccessAt: null }],
      undefined,
      telegram,
    );
    f.persist.mockResolvedValue({
      jobsCreated: 0,
      jobsUpdated: 0,
      jobsFound: 1,
      jobsSkipped: 1,
    });
    await f.complete(partial);
    const { data } = f.tx.notification.create.mock.calls[0][0];
    expect(data.body).toContain('неповний збір');
    expect(data.body).toContain('Оброблено: 1 · Відхилено: 1');
    expect(data.body).toContain('NORMALIZATION_FAILED');
    expect(data.body).not.toContain('Останній успіх');
    expect(f.wake).toHaveBeenCalledOnce();
  });
  it('wakes after a real scheduled result even when there are no vacancies', async () => {
    const f = fixture(
      { ...run, trigger: 'LOCAL' },
      [healthy],
      undefined,
      telegram,
    );
    f.tx.$queryRaw
      .mockResolvedValueOnce([{ now }])
      .mockResolvedValueOnce([{ now }])
      .mockResolvedValueOnce([{ offline: true, lastResultAt: later(-7200) }]);
    f.tx.notification.create.mockResolvedValue({ id: 'recovery' });
    await f.complete();
    expect(f.tx.notification.create.mock.calls[0][0].data.isMonitor).toBe(true);
    expect(f.wake).toHaveBeenCalledOnce();
  });
  it('recovers on a successful empty snapshot and ignores a healthy run', async () => {
    const f = fixture(run, [incident], undefined, telegram);
    await f.complete();
    expect(f.tx.notification.create.mock.calls[0][0].data.body).toContain(
      'збір відновлено',
    );
    expect(f.wake).toHaveBeenCalledOnce();
    const healthyRun = fixture(run, [healthy], undefined, telegram);
    await healthyRun.complete();
    expect(healthyRun.wake).not.toHaveBeenCalled();
  });
  it('never wakes a worker after an outbox write rolls back', async () => {
    const f = fixture(run, [warning], undefined, telegram);
    f.tx.notification.create.mockRejectedValueOnce(Error('rollback'));
    await expect(f.complete(failed)).rejects.toThrow('rollback');
    expect(f.wake).not.toHaveBeenCalled();
  });
  it.each(['complete', 'heartbeat', 'acquire'] as const)(
    'reports a committed expiry on %s only for an enabled source',
    async (op) => {
      const expired = { ...run, leaseExpiresAt: now };
      const f = fixture(
        op === 'acquire' ? null : expired,
        [warning],
        undefined,
        telegram,
      );
      if (op === 'acquire') {
        f.tx.scrapeRun.findFirst.mockResolvedValue(expired);
        await f.acquire();
      } else
        await expect(f[op]()).rejects.toMatchObject(
          rejectsWith('LEASE_EXPIRED'),
        );
      expect(f.wake).toHaveBeenCalledOnce();
      expect(f.tx.notification.create.mock.calls[0][0].data.body).toContain(
        'LEASE_EXPIRED',
      );
      const disabled = fixture(
        expired,
        [{ ...warning, isEnabled: false }],
        undefined,
        telegram,
      );
      await expect(disabled.complete()).rejects.toMatchObject(
        rejectsWith('LEASE_EXPIRED'),
      );
      expect(disabled.tx.notification.create).not.toHaveBeenCalled();
    },
  );
});
