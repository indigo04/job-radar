// Verify atomic ingestion, rollback and completion replay in the isolated test database.
import 'reflect-metadata';

import assert from 'node:assert/strict';
import fs from 'node:fs';

import { randomUUID, randomBytes } from 'node:crypto';
import { NestFactory } from '@nestjs/core';

// ================================================
// Isolated database configuration.
// ================================================

assert.ok(process.env.DATABASE_URL);

const databaseUrl = new URL(process.env.DATABASE_URL);

assert.ok(['postgresql:', 'postgres:'].includes(databaseUrl.protocol));

assert.ok(['localhost', '127.0.0.1'].includes(databaseUrl.hostname));

assert.equal(databaseUrl.port, '5433');
assert.equal(databaseUrl.pathname, '/jobradar');

databaseUrl.pathname = '/jobradar_lease_test';
databaseUrl.search = '';
databaseUrl.searchParams.set('schema', 'public');

process.env.DATABASE_URL = databaseUrl.toString();
process.env.NOTIFICATIONS_ENABLED = 'false';

process.env.SCRAPE_LEASE_TTL_SECONDS = '300';
process.env.SCRAPE_LEASE_HEARTBEAT_SECONDS = '60';
process.env.SCRAPE_LEASE_MAX_LIFETIME_SECONDS = '1800';

process.env.MATCHING_PROFILE_JSON = '';
process.env.MATCHING_PROFILE_PATH = 'matching-profile.example.json';

const { AppModule } = await import('../dist/app.module.js');

const { PrismaService } = await import('../dist/prisma/prisma.service.js');

const { ScrapeRunLeaseService } =
  await import('../dist/internal-api/lease/scrape-run-lease.service.js');

const { TransactionalIngestionService } =
  await import('../dist/internal-api/ingestion/transactional-ingestion.service.js');

const { JobIngestionPersistenceService } =
  await import('../dist/internal-api/ingestion/job-ingestion-persistence.service.js');

const { completeScrapeRunSchema } =
  await import('../dist/internal-api/schemas/scrape-run.schema.js');

const { hashCompletionResult } =
  await import('../dist/internal-api/ingestion/completion-hash.js');

const { readDatabaseTime } =
  await import('../dist/internal-api/lease/database-time.js');

// ================================================
// Stable baseline.
// ================================================

const BASELINE = '../scraper/diagnostics/jobico-final-baseline';

const EXPECTED_COUNTS = {
  DJINNI: 60,
  DOU: 21,
  JOBICO: 494,
};

const fixtures = new Map();

for (const [source, count] of Object.entries(EXPECTED_COUNTS)) {
  const jobs = JSON.parse(
    fs.readFileSync(
      `${BASELINE}/${source.toLowerCase()}-normalized.json`,
      'utf8',
    ),
  );

  assert.equal(jobs.length, count);

  assert.ok(jobs.every((job) => job.source === source));

  fixtures.set(source, jobs);
}

const allJobs = [...fixtures.values()].flat();

const baselineSkills = new Set(allJobs.flatMap((job) => job.skills));

const baselineRelations = allJobs.reduce(
  (sum, job) => sum + job.skills.length,
  0,
);

assert.equal(allJobs.length, 575);
assert.equal(baselineSkills.size, 142);
assert.equal(baselineRelations, 1152);

const checks = [];
const requestIds = new Set();

const extraJobId = `test-${randomUUID()}`;
const extraSkill = `test-skill-${randomUUID()}`;

const completedExecutions = new Map();

let cleanupAllowed = false;
let sourceSnapshots = [];

/** Record a completed scenario after its assertions succeed. */
function pass(name) {
  checks.push({
    check: name,
    status: 'PASSED',
  });

  console.log(`[PASS] ${name}`);
}

/** Construct a source result for transactional persistence tests. */
function createExecution(source, jobs, options = {}) {
  return {
    source,
    status: 'SUCCESS',

    startedAt: '2026-12-08T12:00:00.000Z',
    finishedAt: '2026-12-08T12:00:01.000Z',
    durationMs: 1000,

    counts: {
      fetched: jobs.length,
      normalized: jobs.length,
      rejected: 0,
      duplicates: 0,
    },

    jobs,
    issues: [],

    ...options,
  };
}

/** Verify the partition of observed jobs into creates, updates and skips. */
function assertPersistence(response, created, updated, skipped) {
  assert.deepStrictEqual(response.persistence, {
    jobsFound: created + updated + skipped,
    jobsCreated: created,
    jobsUpdated: updated,
    jobsSkipped: skipped,
  });
}

/** Require the operation to fail with the expected error. */
async function expectError(operation, status, code) {
  await assert.rejects(operation, (error) => {
    assert.equal(error.getStatus?.(), status);
    assert.equal(error.getResponse?.()?.code, code);

    return true;
  });
}

const app = await NestFactory.createApplicationContext(AppModule, {
  logger: false,
  abortOnError: false,
});

try {
  const prisma = app.get(PrismaService);

  const lease = app.get(ScrapeRunLeaseService);

  const ingestion = app.get(TransactionalIngestionService);

  const persistence = app.get(JobIngestionPersistenceService);

  async function getSource(name) {
    return prisma.source.findUniqueOrThrow({
      where: { name },
    });
  }

  async function getRun(id) {
    return prisma.scrapeRun.findUniqueOrThrow({
      where: { id },
    });
  }

  async function acquire(source) {
    const input = {
      requestId: randomUUID(),
      source,
      trigger: 'MANUAL',
      leaseToken: randomBytes(32).toString('hex'),
    };

    requestIds.add(input.requestId);

    return {
      input,
      run: await lease.acquire(input),
    };
  }

  function createCompletion(execution, result) {
    return completeScrapeRunSchema.parse({
      leaseToken: execution.input.leaseToken,
      result,
    });
  }

  function complete(execution, payload) {
    return ingestion.complete(execution.run.runId, payload);
  }

  async function snapshotJobs() {
    return prisma.job.findMany({
      orderBy: { id: 'asc' },

      include: {
        skills: {
          orderBy: { name: 'asc' },
        },
      },
    });
  }

  async function assertEmptyDatabase() {
    assert.equal(await prisma.job.count(), 0);
    assert.equal(await prisma.skill.count(), 0);
    assert.equal(await prisma.scrapeRun.count(), 0);
    assert.equal(await prisma.notification.count(), 0);
  }

  async function assertBaselineRelations() {
    const rows = await prisma.job.findMany({
      include: {
        source: true,
        skills: true,
      },
    });

    assert.equal(rows.length, 575);

    const rowsByKey = new Map(
      rows.map((row) => [`${row.source.name}:${row.externalId}`, row]),
    );

    for (const job of allJobs) {
      const row = rowsByKey.get(`${job.source}:${job.externalId}`);

      assert.ok(row);

      assert.deepStrictEqual(
        row.skills.map((skill) => skill.name).sort(),
        [...job.skills].sort(),
      );
    }

    const dictionary = await prisma.skill.findMany();

    assert.deepStrictEqual(
      dictionary.map((skill) => skill.name).sort(),
      [...baselineSkills].sort(),
    );

    assert.equal(
      rows.reduce((sum, row) => sum + row.skills.length, 0),
      1152,
    );
  }

  try {
    // ==============================================
    // Verify database before any writes.
    // ==============================================

    const database = await prisma.$queryRaw`
      SELECT
        current_database()::text AS "database",
        current_schema()::text AS "schema"
    `;

    assert.deepStrictEqual(database, [
      {
        database: 'jobradar_lease_test',
        schema: 'public',
      },
    ]);

    await assertEmptyDatabase();

    sourceSnapshots = await prisma.source.findMany({
      orderBy: { name: 'asc' },
    });

    assert.equal(sourceSnapshots.length, 3);

    assert.equal((await getSource('DJINNI')).isEnabled, true);

    assert.equal((await getSource('DOU')).isEnabled, true);

    assert.equal((await getSource('JOBICO')).isEnabled, false);

    cleanupAllowed = true;

    // Enable JOBICO ONLY in the isolated test database.
    // No external requests are performed.

    await prisma.source.update({
      where: { name: 'JOBICO' },

      data: {
        isEnabled: true,
      },
    });

    // ==============================================
    // 1. Complete all 575 baseline vacancies.
    // ==============================================

    for (const [source, jobs] of fixtures) {
      const execution = await acquire(source);

      const payload = createCompletion(
        execution,
        createExecution(source, jobs),
      );

      const response = await complete(execution, payload);

      assert.equal(response.status, 'SUCCESS');
      assert.equal(response.replayed, false);

      assert.equal(response.runId, execution.run.runId);

      assert.equal(response.requestId, execution.input.requestId);

      assert.equal(response.source, source);

      assert.equal(response.startedAt, execution.run.startedAt);

      assert.equal(response.durationMs, 1000);

      assert.deepStrictEqual(response.counts, payload.result.counts);

      assertPersistence(response, jobs.length, 0, 0);

      const stored = await getRun(response.runId);

      assert.equal(stored.status, 'SUCCESS');
      assert.equal(stored.leaseExpiresAt, null);

      assert.equal(stored.completionHash, hashCompletionResult(payload.result));

      assert.equal(stored.finishedAt.toISOString(), response.finishedAt);

      assert.equal(stored.jobsCreated, jobs.length);

      assert.equal(
        (await getSource(source)).lastSuccessAt.toISOString(),
        response.finishedAt,
      );

      completedExecutions.set(source, {
        execution,
        payload,
        response,
      });
    }

    await assertBaselineRelations();

    pass('Completed 575 jobs, 142 skills and 1152 relations');

    // ==============================================
    // 2. Replay committed completion without writes.
    // ==============================================

    const beforeReplay = await snapshotJobs();

    for (const item of completedExecutions.values()) {
      const runBefore = await getRun(item.response.runId);

      const sourceBefore = await getSource(item.response.source);

      const replay = await complete(item.execution, item.payload);

      assert.deepStrictEqual(replay, {
        ...item.response,
        replayed: true,
      });

      assert.deepStrictEqual(await getRun(item.response.runId), runBefore);

      assert.deepStrictEqual(
        await getSource(item.response.source),
        sourceBefore,
      );
    }

    assert.deepStrictEqual(await snapshotJobs(), beforeReplay);

    assert.equal(await prisma.scrapeRun.count(), 3);

    pass('Completion replay preserves original counters and database state');

    // ==============================================
    // 3. Reject changed payload and invalid token.
    // ==============================================

    const first = completedExecutions.get('DJINNI');

    const changed = createCompletion(first.execution, {
      ...first.payload.result,
      durationMs: 999,
    });

    await expectError(
      () => complete(first.execution, changed),
      409,
      'COMPLETION_CONFLICT',
    );

    await expectError(
      () =>
        complete(first.execution, {
          ...first.payload,
          leaseToken: randomBytes(32).toString('hex'),
        }),
      403,
      'LEASE_TOKEN_INVALID',
    );

    assert.deepStrictEqual(await snapshotJobs(), beforeReplay);

    pass('Changed completion and invalid credentials rejected');

    // ==============================================
    // 4. New execution with identical vacancies.
    // ==============================================

    const repeated = await acquire('DJINNI');

    const repeatedResponse = await complete(
      repeated,
      createCompletion(
        repeated,
        createExecution('DJINNI', fixtures.get('DJINNI')),
      ),
    );

    assert.equal(repeatedResponse.replayed, false);

    assertPersistence(repeatedResponse, 0, 0, 60);

    await assertBaselineRelations();

    pass('New execution with identical jobs creates no duplicates');

    // ==============================================
    // 5. PARTIAL execution.
    // ==============================================

    const original = fixtures
      .get('DJINNI')
      .find((job) => job.skills.length > 0);

    assert.ok(original);

    const partial = await acquire('DJINNI');

    const successBeforePartial = (await getSource('DJINNI')).lastSuccessAt;

    const modifiedJob = {
      ...original,
      title: 'Updated integration test vacancy',
      skills: [],
    };

    const partialResult = createExecution('DJINNI', [modifiedJob], {
      status: 'PARTIAL',

      counts: {
        fetched: 2,
        normalized: 1,
        rejected: 1,
        duplicates: 0,
      },

      issues: [
        {
          stage: 'NORMALIZE',
          code: 'NORMALIZATION_FAILED',
          message: 'Invalid raw vacancy',
          rawIndex: 1,
        },
      ],
    });

    const partialResponse = await complete(
      partial,
      createCompletion(partial, partialResult),
    );

    assert.equal(partialResponse.status, 'PARTIAL');

    assertPersistence(partialResponse, 0, 1, 0);

    const partialRun = await getRun(partial.run.runId);

    assert.equal(partialRun.jobsRejected, 1);

    assert.deepStrictEqual(partialRun.issues, partialResult.issues);

    assert.equal(partialRun.leaseExpiresAt, null);

    assert.deepStrictEqual(
      (await getSource('DJINNI')).lastSuccessAt,
      successBeforePartial,
    );

    const modifiedRow = await prisma.job.findUniqueOrThrow({
      where: {
        sourceId_externalId: {
          sourceId: (await getSource('DJINNI')).id,
          externalId: original.externalId,
        },
      },

      include: {
        skills: true,
      },
    });

    assert.equal(modifiedRow.title, modifiedJob.title);
    assert.equal(modifiedRow.skills.length, 0);
    assert.equal(await prisma.job.count(), 575);

    pass('PARTIAL completion persists valid jobs and execution issues');

    // ==============================================
    // 6. FAILED execution.
    // ==============================================

    const failed = await acquire('DJINNI');

    const jobsBeforeFailure = await snapshotJobs();

    const failedResult = createExecution('DJINNI', [], {
      status: 'FAILED',

      counts: {
        fetched: null,
        normalized: 0,
        rejected: 0,
        duplicates: 0,
      },

      issues: [
        {
          stage: 'FETCH',
          code: 'FETCH_FAILED',
          message: 'Integration test fetch failure',
        },
      ],
    });

    const failedPayload = createCompletion(failed, failedResult);

    const failedResponse = await complete(failed, failedPayload);

    assert.equal(failedResponse.status, 'FAILED');

    assertPersistence(failedResponse, 0, 0, 0);

    const failedRun = await getRun(failed.run.runId);

    assert.equal(failedRun.leaseExpiresAt, null);
    assert.equal(failedRun.jobsFetched, null);

    assert.deepStrictEqual(failedRun.issues, failedResult.issues);

    assert.equal(failedRun.errorMessage, 'Scraper execution failed');

    assert.deepStrictEqual(await complete(failed, failedPayload), {
      ...failedResponse,
      replayed: true,
    });

    assert.deepStrictEqual(await snapshotJobs(), jobsBeforeFailure);

    assert.deepStrictEqual(
      (await getSource('DJINNI')).lastSuccessAt,
      successBeforePartial,
    );

    pass('FAILED completion releases lease without modifying vacancies');

    // ==============================================
    // 7. Source mismatch and expired lease.
    // ==============================================

    const expired = await acquire('DJINNI');

    const beforeExpiration = await snapshotJobs();

    await expectError(
      () =>
        complete(
          expired,
          createCompletion(expired, createExecution('DOU', [])),
        ),
      409,
      'COMPLETION_SOURCE_MISMATCH',
    );

    assert.equal((await getRun(expired.run.runId)).status, 'RUNNING');

    const now = await readDatabaseTime(prisma);

    await prisma.scrapeRun.update({
      where: {
        id: expired.run.runId,
      },

      data: {
        startedAt: new Date(now.getTime() - 600_000),
        leaseExpiresAt: new Date(now.getTime() - 1000),
      },
    });

    await expectError(
      () =>
        complete(
          expired,
          createCompletion(expired, createExecution('DJINNI', [original])),
        ),
      409,
      'LEASE_EXPIRED',
    );

    const expiredRun = await getRun(expired.run.runId);

    assert.equal(expiredRun.status, 'FAILED');
    assert.equal(expiredRun.completionHash, null);
    assert.equal(expiredRun.leaseExpiresAt, null);

    assert.deepStrictEqual(await snapshotJobs(), beforeExpiration);

    pass('Source mismatch and expired lease prevent persistence');

    // ==============================================
    // 8. Disabled source and committed replay.
    // ==============================================

    const disabled = await acquire('JOBICO');

    await prisma.source.update({
      where: { name: 'JOBICO' },

      data: {
        isEnabled: false,
      },
    });

    await expectError(
      () =>
        complete(
          disabled,
          createCompletion(disabled, createExecution('JOBICO', [])),
        ),
      409,
      'SOURCE_DISABLED',
    );

    const disabledRun = await getRun(disabled.run.runId);

    assert.equal(disabledRun.status, 'FAILED');
    assert.equal(disabledRun.leaseExpiresAt, null);
    assert.equal(disabledRun.completionHash, null);

    const previousJobico = completedExecutions.get('JOBICO');

    const disabledReplay = await complete(
      previousJobico.execution,
      previousJobico.payload,
    );

    assert.deepStrictEqual(disabledReplay, {
      ...previousJobico.response,
      replayed: true,
    });

    assert.equal((await getSource('JOBICO')).isEnabled, false);

    pass(
      'Disabled source rejects active completion but permits committed replay',
    );

    // ==============================================
    // 9. Transaction rollback after persistence.
    // ==============================================

    const rollback = await acquire('DJINNI');

    const rollbackPayload = createCompletion(
      rollback,
      createExecution('DJINNI', [
        {
          ...original,
          externalId: extraJobId,
          skills: [extraSkill],
        },
      ]),
    );

    const jobsBeforeRollback = await snapshotJobs();

    const skillsBeforeRollback = await prisma.skill.findMany({
      orderBy: { name: 'asc' },
    });

    const runBeforeRollback = await getRun(rollback.run.runId);

    const sourceBeforeRollback = await getSource('DJINNI');

    const injectedError = new Error('Intentional post-persistence failure');

    const originalPersist = persistence.persist;

    let reachedPersistence = false;

    // Execute real persistence, then simulate an error.
    // TransactionalIngestionService must roll it back.

    persistence.persist = async function (...args) {
      const result = await originalPersist.apply(this, args);

      reachedPersistence = true;

      const tx = args[0];

      assert.equal(await tx.job.count(), 576);

      assert.ok(
        await tx.skill.findUnique({
          where: { name: extraSkill },
        }),
      );

      assert.equal(result.jobsCreated, 1);

      throw injectedError;
    };

    try {
      await assert.rejects(
        () => complete(rollback, rollbackPayload),

        (error) => error === injectedError,
      );
    } finally {
      persistence.persist = originalPersist;
    }

    assert.equal(reachedPersistence, true);

    assert.deepStrictEqual(await snapshotJobs(), jobsBeforeRollback);

    assert.deepStrictEqual(
      await prisma.skill.findMany({
        orderBy: { name: 'asc' },
      }),
      skillsBeforeRollback,
    );

    assert.deepStrictEqual(await getRun(rollback.run.runId), runBeforeRollback);

    assert.deepStrictEqual(await getSource('DJINNI'), sourceBeforeRollback);

    // Retry the same payload after rollback.

    const retried = await complete(rollback, rollbackPayload);

    assert.equal(retried.status, 'SUCCESS');
    assert.equal(retried.replayed, false);

    assertPersistence(retried, 1, 0, 0);

    assert.equal(await prisma.job.count(), 576);
    assert.equal(await prisma.skill.count(), 143);

    pass(
      'Persistence failure rolls back all writes and allows successful retry',
    );

    assert.equal(await prisma.notification.count(), 0);
  } finally {
    // ==============================================
    // Cleanup only our isolated test records.
    // ==============================================

    if (cleanupAllowed) {
      await prisma.$transaction(async (tx) => {
        for (const source of sourceSnapshots) {
          const externalIds = (fixtures.get(source.name) ?? []).map(
            (job) => job.externalId,
          );

          if (source.name === 'DJINNI') {
            externalIds.push(extraJobId);
          }

          await tx.job.deleteMany({
            where: {
              sourceId: source.id,

              externalId: {
                in: externalIds,
              },
            },
          });
        }

        await tx.skill.deleteMany({
          where: {
            name: {
              in: [...baselineSkills, extraSkill],
            },

            jobs: {
              none: {},
            },
          },
        });

        await tx.scrapeRun.deleteMany({
          where: {
            requestId: {
              in: [...requestIds],
            },
          },
        });

        for (const source of sourceSnapshots) {
          await tx.source.update({
            where: {
              id: source.id,
            },

            data: {
              isEnabled: source.isEnabled,
              lastAttemptAt: source.lastAttemptAt,
              lastSuccessAt: source.lastSuccessAt,
              updatedAt: source.updatedAt,
            },
          });
        }
      });
    }
  }

  await assertEmptyDatabase();

  assert.deepStrictEqual(
    await prisma.source.findMany({
      orderBy: { name: 'asc' },
    }),
    sourceSnapshots,
  );

  const relations = await prisma.$queryRaw`
    SELECT COUNT(*)::int AS "count"
    FROM public."_JobToSkill"
  `;

  assert.deepStrictEqual(relations, [{ count: 0 }]);

  pass('Test database cleanup completed');

  assert.equal(checks.length, 10);

  console.log('\n=== TRANSACTIONAL INGESTION SUMMARY ===');

  console.table(checks);

  console.log('\nTRANSACTIONAL INGESTION VALIDATION: PASSED');
} finally {
  await app.close();
}
