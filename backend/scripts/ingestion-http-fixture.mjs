// Shared loopback Nest server and PostgreSQL assertions for the HTTP validators.
import 'reflect-metadata';

import assert from 'node:assert/strict';
import fs from 'node:fs';

import { randomUUID, randomBytes } from 'node:crypto';
import { NestFactory } from '@nestjs/core';

// ================================================
// Isolated test database.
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

export const API_KEY = randomBytes(32).toString('hex');

process.env.INTERNAL_API_KEY = API_KEY;

// Keep all integration runs deterministic across developer machines.
process.env.MATCHING_PROFILE_JSON = '';
process.env.MATCHING_PROFILE_PATH = 'matching-profile.example.json';

const { ScraperWatchdog } = await import('../dist/notifications/scraper-monitor.js');

const { NotificationWorker } = await import('../dist/notifications/notification-worker.js');

const { MatchingService } = await import('../dist/matching/matching.service.js');

const { AppModule } = await import('../dist/app.module.js');

const { PrismaService } = await import('../dist/prisma/prisma.service.js');

const { TransactionalIngestionService } =
  await import('../dist/internal-api/ingestion/transactional-ingestion.service.js');

const { JobIngestionPersistenceService } =
  await import('../dist/internal-api/ingestion/job-ingestion-persistence.service.js');

const { completeScrapeRunSchema } =
  await import('../dist/internal-api/schemas/scrape-run.schema.js');

const { INGESTION_LIMITS } =
  await import('../dist/internal-api/schemas/ingestion.limits.js');

const { hashCompletionResult } =
  await import('../dist/internal-api/ingestion/completion-hash.js');

// ================================================
// Stable regression baseline.
// ================================================

const BASELINE = new URL(
  '../../scraper/diagnostics/jobico-final-baseline/',
  import.meta.url,
);

const EXPECTED_COUNTS = {
  DJINNI: 60,
  DOU: 21,
  JOBICO: 494,
};

export const fixtures = new Map();

for (const [source, count] of Object.entries(EXPECTED_COUNTS)) {
  const jobs = JSON.parse(
    fs.readFileSync(
      new URL(`${source.toLowerCase()}-normalized.json`, BASELINE),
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

export const extraJobId = `test-job-${randomUUID()}`;
export const extraSkill = `test-skill-${randomUUID()}`;

const apps = [];
const requestIds = new Set();

let prisma;

/** Start an isolated Nest instance backed by the local validation database. */
export async function createInstance() {
  const app = await NestFactory.create(AppModule, {
    logger: false,
    abortOnError: false,
  });

  apps.push(app);

  app.setGlobalPrefix('api/v1');

  app.useBodyParser('json', {
    limit: INGESTION_LIMITS.bodyBytes,
  });

  await app.listen(0, '127.0.0.1');

  const address = app.getHttpServer().address();

  assert.ok(address && typeof address === 'object');

  const client = app.get(PrismaService);
  await verifyDatabase(client);

  return {
    prisma: client,

    matching: app.get(MatchingService),
    notifications: app.get(NotificationWorker),
    watchdog: app.get(ScraperWatchdog),

    ingestion: app.get(TransactionalIngestionService),

    persistence: app.get(JobIngestionPersistenceService),

    baseUrl: `http://127.0.0.1:${address.port}/api/v1`,
  };
}

/** Confirm the active database and schema before allowing fixture writes. */
async function verifyDatabase(client) {
  const rows = await client.$queryRaw`
    SELECT
      current_database()::text AS "database",
      current_schema()::text AS "schema"
  `;

  assert.deepStrictEqual(rows, [
    {
      database: 'jobradar_lease_test',
      schema: 'public',
    },
  ]);
}

/** Track requests from both validators and the scraper before the first network write. */
export function trackAcquisition(requestId) {
  requestIds.add(requestId);
}

/** Register each request before sending it so cleanup also handles lost responses. */
export function createAcquisition(source, trigger = 'MANUAL') {
  const input = {
    requestId: randomUUID(),
    source,
    trigger,
    leaseToken: randomBytes(32).toString('hex'),
  };

  trackAcquisition(input.requestId);
  return input;
}

/** Construct a completion request from a saved source snapshot. */
export function createPayload(execution, jobs, overrides = {}) {
  return completeScrapeRunSchema.parse({
    leaseToken: execution.input.leaseToken,

    result: {
      source: execution.input.source,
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

      ...overrides,
    },
  });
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

/** Read the persisted source state for post-transaction assertions. */
export async function getSource(name) {
  return prisma.source.findUniqueOrThrow({
    where: { name },
  });
}

/** Read the stored execution record independently of the service response. */
export async function getRun(id) {
  return prisma.scrapeRun.findUniqueOrThrow({
    where: { id },
  });
}

/** Capture comparable job state to detect unintended writes on replay or rollback. */
export async function snapshotJobs() {
  return prisma.job.findMany({
    orderBy: { id: 'asc' },

    include: {
      skills: {
        orderBy: { name: 'asc' },
      },
    },
  });
}

/** Capture dictionary state to detect unexpected changes during ingestion. */
export async function snapshotSkills() {
  return prisma.skill.findMany({
    orderBy: { name: 'asc' },
  });
}

/** Check isolation before inserting test fixtures. */
async function assertEmptyDatabase() {
  assert.equal(await prisma.job.count(), 0);
  assert.equal(await prisma.skill.count(), 0);
  assert.equal(await prisma.scrapeRun.count(), 0);
  assert.equal(await prisma.notification.count(), 0);

  const relations = await prisma.$queryRaw`
    SELECT COUNT(*)::int AS "count"
    FROM public."_JobToSkill"
  `;

  assert.deepStrictEqual(relations, [{ count: 0 }]);
}

/** Verify that the terminal run and corresponding writes are visible after commit. */
export async function assertReceipt(
  body,
  execution,
  payload,
  created,
  updated,
  skipped,
) {
  assert.equal(body.runId, execution.run.runId);
  assert.equal(body.requestId, execution.input.requestId);
  assert.equal(body.source, execution.input.source);

  assert.equal(body.status, payload.result.status);
  assert.equal(body.startedAt, execution.run.startedAt);
  assert.equal(body.durationMs, payload.result.durationMs);

  assert.equal(body.replayed, false);

  assert.deepStrictEqual(body.counts, payload.result.counts);

  assertPersistence(body, created, updated, skipped);

  assert.ok(!JSON.stringify(body).includes(execution.input.leaseToken));

  assert.ok(!JSON.stringify(body).includes(API_KEY));

  const stored = await getRun(body.runId);

  assert.equal(stored.status, body.status);
  assert.equal(stored.leaseExpiresAt, null);

  assert.equal(stored.completionHash, hashCompletionResult(payload.result));

  assert.equal(stored.finishedAt.toISOString(), body.finishedAt);

  assert.deepStrictEqual(
    {
      fetched: stored.jobsFetched,
      normalized: stored.jobsNormalized,
      rejected: stored.jobsRejected,
      duplicates: stored.jobsDuplicates,
    },
    body.counts,
  );

  assert.deepStrictEqual(
    {
      jobsFound: stored.jobsFound,
      jobsCreated: stored.jobsCreated,
      jobsUpdated: stored.jobsUpdated,
      jobsSkipped: stored.jobsSkipped,
    },
    body.persistence,
  );

  assert.deepStrictEqual(stored.issues, payload.result.issues);

  if (body.status === 'SUCCESS') {
    assert.equal(
      (await getSource(body.source)).lastSuccessAt.toISOString(),

      body.finishedAt,
    );
  }
}

/** Verify persisted job-to-skill links against the reference data. */
export async function assertBaselineRelations() {
  const rows = await prisma.job.findMany({
    include: {
      source: true,
      skills: true,
    },
  });

  assert.equal(rows.length, 575);

  const byKey = new Map(
    rows.map((row) => [`${row.source.name}:${row.externalId}`, row]),
  );

  const skillIdsByName = new Map();

  for (const input of allJobs) {
    const row = byKey.get(`${input.source}:${input.externalId}`);

    assert.ok(row);

    assert.deepStrictEqual(
      row.skills.map((skill) => skill.name).sort(),
      [...input.skills].sort(),
    );

    for (const skill of row.skills) {
      const previousId = skillIdsByName.get(skill.name);

      if (previousId !== undefined) {
        assert.equal(previousId, skill.id);
      }

      skillIdsByName.set(skill.name, skill.id);
    }
  }

  const dictionary = await snapshotSkills();

  assert.deepStrictEqual(
    dictionary.map((skill) => skill.name).sort(),
    [...baselineSkills].sort(),
  );

  assert.equal(skillIdsByName.size, 142);

  assert.equal(
    rows.reduce((sum, row) => sum + row.skills.length, 0),
    1152,
  );
}

/** Temporarily allow the XML fixture after checking the default disabled state. */
export async function enableJobico() {
  await prisma.source.update({
    where: { name: 'JOBICO' },
    data: { isEnabled: true },
  });
}

/** Remove only registered fixtures and verify exact restoration of the source rows. */
async function restoreDatabase(sourceSnapshots, monitor) {
  await prisma.$transaction(
    async (tx) => {
      // The isolated database was empty before the validator started.
      await tx.scraperMonitor.update({ where: { id: 1 }, data: monitor });
      await tx.notification.deleteMany({ where: { isMonitor: true } });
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
            failureCount: source.failureCount,
            failureSince: source.failureSince,
            updatedAt: source.updatedAt,
          },
        });
      }
    },

    {
      maxWait: 5000,
      timeout: 60_000,
    },
  );

  await assertEmptyDatabase();

  assert.deepStrictEqual(
    await prisma.source.findMany({
      orderBy: { name: 'asc' },
    }),
    sourceSnapshots,
  );
}

/**
 * Run one validator per process against an empty, seeded test database.
 * Start cleanup only after checking the database, schema and initial source state.
 */
export async function withIngestionFixture(validate) {
  try {
    const instance = await createInstance();
    prisma = instance.prisma;
    await assertEmptyDatabase();

    const monitor = await prisma.scraperMonitor.findUniqueOrThrow({
      where: { id: 1 },
      select: { offline: true, lastResultAt: true, eventId: true },
    });
    const sourceSnapshots = await prisma.source.findMany({
      orderBy: { name: 'asc' },
    });
    assert.equal(sourceSnapshots.length, 3);
    assert.equal((await getSource('DJINNI')).isEnabled, true);
    assert.equal((await getSource('DOU')).isEnabled, true);
    assert.equal((await getSource('JOBICO')).isEnabled, false);

    try {
      await validate(instance);
    } finally {
      await restoreDatabase(sourceSnapshots, monitor);
    }
  } finally {
    const results = await Promise.allSettled(apps.map((app) => app.close()));

    assert.equal(
      results.filter((result) => result.status === 'rejected').length,
      0,
      'Failed to close test applications',
    );
  }
}
