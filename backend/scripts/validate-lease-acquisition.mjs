// Verify source locking, concurrent acquisition and replay in the isolated test database.
import 'reflect-metadata';

import assert from 'node:assert/strict';

import { randomUUID, randomBytes } from 'node:crypto';

import { spawnSync } from 'node:child_process';

import { NestFactory } from '@nestjs/core';

// =================================================
// 1. Isolated database configuration.
// =================================================

assert.ok(process.env.DATABASE_URL, 'DATABASE_URL is missing');

const databaseUrl = new URL(process.env.DATABASE_URL);

// Prevent accidental execution against production.

assert.ok(
  ['localhost', '127.0.0.1'].includes(databaseUrl.hostname),
  'Lease tests require local PostgreSQL',
);

assert.equal(databaseUrl.port, '5433');

assert.equal(databaseUrl.pathname, '/jobradar');

databaseUrl.pathname = '/jobradar_lease_test';

databaseUrl.searchParams.set('schema', 'public');

process.env.DATABASE_URL = databaseUrl.toString();

process.env.SCRAPE_LEASE_TTL_SECONDS = '300';
process.env.SCRAPE_LEASE_HEARTBEAT_SECONDS = '60';
process.env.SCRAPE_LEASE_MAX_LIFETIME_SECONDS = '1800';

// Apply existing migrations to the test database.

const migration = spawnSync(
  'npm',
  [
    'exec',
    '--',
    'prisma',
    'migrate',
    'deploy',
    '--config',
    'prisma7.config.ts',
  ],
  {
    env: process.env,
    stdio: 'inherit',
  },
);

assert.equal(migration.status, 0, 'Test database migration failed');

// Import AppModule only after overriding DATABASE_URL.

const { AppModule } = await import('../dist/app.module.js');

const { PrismaService } = await import('../dist/prisma/prisma.service.js');

const { ScrapeRunLeaseService } =
  await import('../dist/internal-api/lease/scrape-run-lease.service.js');

const { hashLeaseToken } =
  await import('../dist/internal-api/lease/lease-token.js');

const { readDatabaseTime } =
  await import('../dist/internal-api/lease/database-time.js');

const app = await NestFactory.createApplicationContext(AppModule, {
  logger: false,
  abortOnError: false,
});

const prisma = app.get(PrismaService);

const service = app.get(ScrapeRunLeaseService);

const requestIds = new Set();

const checks = [];

let databaseVerified = false;

/** Create a lease request with fresh test credentials and optional overrides. */
function createInput(source = 'DJINNI', trigger = 'MANUAL') {
  const requestId = randomUUID();

  requestIds.add(requestId);

  return {
    requestId,
    source,
    trigger,

    leaseToken: randomBytes(32).toString('hex'),
  };
}

/** Record a completed scenario after its assertions succeed. */
function markPassed(name) {
  checks.push({
    check: name,
    status: 'PASSED',
  });

  console.log(`[PASS] ${name}`);
}

/** Verify that an operation rejects with the expected API failure. */
async function expectApiError(operation, status, code) {
  await assert.rejects(
    operation,

    (error) => {
      assert.equal(error.getStatus?.(), status, 'Unexpected HTTP status');

      assert.equal(error.getResponse?.()?.code, code, 'Unexpected error code');

      return true;
    },
  );
}

/** Read the persisted source state for post-transaction assertions. */
async function getSource(name) {
  return prisma.source.findUniqueOrThrow({
    where: { name },
  });
}

/** Read the stored execution record independently of the service response. */
async function getRun(id) {
  return prisma.scrapeRun.findUniqueOrThrow({
    where: { id },
  });
}

/** Close a test-owned run so subsequent scenarios can acquire the source. */
async function finishTestRun(id) {
  // Test setup only.
  // Production completion will use its own service.

  const now = await readDatabaseTime(prisma);

  await prisma.scrapeRun.update({
    where: { id },

    data: {
      status: 'FAILED',
      leaseExpiresAt: null,
      finishedAt: now,

      errorMessage: 'Integration test setup',
    },
  });
}

/** Check the winners and rejected requests of a concurrent acquisition. */
async function assertRace(inputs, expectedError) {
  const results = await Promise.allSettled(
    inputs.map((input) => service.acquire(input)),
  );

  const fulfilled = results.filter((item) => item.status === 'fulfilled');

  const rejected = results.filter((item) => item.status === 'rejected');

  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);

  const error = rejected[0].reason;

  assert.equal(error.getStatus?.(), 409);

  assert.equal(error.getResponse?.()?.code, expectedError);

  return fulfilled[0].value;
}

try {
  // =================================================
  // Verify the actual database before any writes.
  // =================================================

  const rows = await prisma.$queryRaw`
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

  databaseVerified = true;

  assert.equal(
    await prisma.scrapeRun.count(),
    0,
    'Expected an empty test scrape_runs table',
  );

  assert.equal(await prisma.job.count(), 0);

  for (const source of [
    {
      name: 'DJINNI',
      baseUrl: 'https://djinni.co',
      isEnabled: true,
    },
    {
      name: 'DOU',
      baseUrl: 'https://jobs.dou.ua',
      isEnabled: true,
    },
    {
      name: 'JOBICO',
      baseUrl: 'https://jobico.io',
      isEnabled: false,
    },
  ]) {
    await prisma.source.upsert({
      where: {
        name: source.name,
      },

      create: source,

      update: {
        ...source,
        lastAttemptAt: null,
        lastSuccessAt: null,
      },
    });
  }

  // WORK_UA is intentionally not seeded.

  assert.equal(
    await prisma.source.findUnique({
      where: { name: 'WORK_UA' },
    }),
    null,
  );

  // =================================================
  // 1. Initial acquire.
  // =================================================

  const initialInput = createInput();

  const first = await service.acquire(initialInput);

  assert.equal(first.replayed, false);

  assert.equal(first.source, 'DJINNI');

  assert.equal(first.requestId, initialInput.requestId);

  assert.equal(first.heartbeatIntervalSeconds, 60);

  assert.equal(
    Date.parse(first.leaseExpiresAt) - Date.parse(first.startedAt),
    300_000,
  );

  const firstRun = await getRun(first.runId);

  assert.equal(firstRun.status, 'RUNNING');

  assert.equal(
    firstRun.leaseTokenHash,
    hashLeaseToken(initialInput.leaseToken),
  );

  assert.equal(firstRun.finishedAt, null);

  assert.equal(firstRun.completionHash, null);

  assert.ok(!Object.hasOwn(first, 'leaseToken'));

  assert.ok(!Object.hasOwn(first, 'leaseTokenHash'));

  const initialSource = await getSource('DJINNI');

  assert.equal(initialSource.lastAttemptAt.toISOString(), first.startedAt);

  assert.equal(initialSource.lastSuccessAt, null);

  markPassed('Initial lease acquisition');

  // =================================================
  // 2. Idempotent acquire replay.
  // =================================================

  const replay = await service.acquire(initialInput);

  assert.deepStrictEqual(replay, {
    ...first,
    replayed: true,
  });

  assert.equal(await prisma.scrapeRun.count(), 1);

  const replaySource = await getSource('DJINNI');

  assert.deepStrictEqual(
    replaySource.lastAttemptAt,
    initialSource.lastAttemptAt,
  );

  markPassed('Idempotent acquire replay');

  // =================================================
  // 3. Conflicting request identity.
  // =================================================

  for (const input of [
    {
      ...initialInput,

      leaseToken: randomBytes(32).toString('hex'),
    },
    {
      ...initialInput,
      trigger: 'GITHUB_ACTIONS',
    },
    {
      ...initialInput,
      source: 'DOU',
    },
  ]) {
    await expectApiError(
      () => service.acquire(input),
      409,
      'ACQUIRE_REQUEST_CONFLICT',
    );
  }

  assert.equal(await prisma.scrapeRun.count(), 1);

  markPassed('Conflicting token, trigger and source rejected');

  // =================================================
  // 4. Source availability.
  // =================================================

  await expectApiError(
    () => service.acquire(createInput('JOBICO')),
    409,
    'SOURCE_DISABLED',
  );

  await expectApiError(
    () => service.acquire(createInput('WORK_UA')),
    404,
    'SOURCE_NOT_FOUND',
  );

  assert.equal(await prisma.scrapeRun.count(), 1);

  markPassed('Disabled and missing sources rejected');

  // =================================================
  // 5. Active lease cannot be replaced.
  // =================================================

  await expectApiError(
    () => service.acquire(createInput()),
    409,
    'SOURCE_ALREADY_RUNNING',
  );

  assert.equal(await prisma.scrapeRun.count(), 1);

  markPassed('Overlapping acquire rejected');

  // =================================================
  // 6. Different sources run independently.
  // =================================================

  const dou = await service.acquire(createInput('DOU'));

  assert.equal(dou.source, 'DOU');

  assert.equal(
    await prisma.scrapeRun.count({
      where: { status: 'RUNNING' },
    }),
    2,
  );

  markPassed('Independent source execution');

  // =================================================
  // 7. Simulate expiration without waiting five minutes.
  // =================================================

  const now = await readDatabaseTime(prisma);

  await prisma.scrapeRun.update({
    where: {
      id: first.runId,
    },

    data: {
      startedAt: new Date(now.getTime() - 600_000),

      leaseExpiresAt: new Date(now.getTime() - 1000),
    },
  });

  await expectApiError(
    () => service.acquire(initialInput),
    409,
    'ACQUIRE_REQUEST_INACTIVE',
  );

  markPassed('Expired acquire request cannot be revived');

  // =================================================
  // 8. Replace expired lease atomically.
  // =================================================

  const replacement = await service.acquire(createInput());

  assert.notEqual(replacement.runId, first.runId);

  const expired = await getRun(first.runId);

  assert.equal(expired.status, 'FAILED');

  assert.equal(expired.leaseExpiresAt, null);

  assert.ok(expired.finishedAt instanceof Date);

  assert.equal(expired.errorMessage, 'Lease expired before completion');

  const replacementRun = await getRun(replacement.runId);

  assert.equal(replacementRun.status, 'RUNNING');

  assert.equal(
    await prisma.scrapeRun.count({
      where: {
        sourceId: firstRun.sourceId,
        status: 'RUNNING',
      },
    }),
    1,
  );

  const updatedSource = await getSource('DJINNI');

  assert.equal(
    updatedSource.lastAttemptAt.toISOString(),
    replacement.startedAt,
  );

  assert.equal(updatedSource.lastSuccessAt, null);

  await expectApiError(
    () => service.acquire(initialInput),
    409,
    'ACQUIRE_REQUEST_INACTIVE',
  );

  markPassed('Expired run finalized and replaced atomically');

  // =================================================
  // 9. Concurrent acquire requests for one source.
  // =================================================

  await finishTestRun(replacement.runId);

  const countBeforeRace = await prisma.scrapeRun.count();

  const winner = await assertRace(
    [createInput('DJINNI', 'LOCAL'), createInput('DJINNI', 'GITHUB_ACTIONS')],

    'SOURCE_ALREADY_RUNNING',
  );

  assert.equal(winner.replayed, false);

  assert.equal(await prisma.scrapeRun.count(), countBeforeRace + 1);

  assert.equal(
    await prisma.scrapeRun.count({
      where: {
        sourceId: firstRun.sourceId,
        status: 'RUNNING',
      },
    }),
    1,
  );

  markPassed('Concurrent acquire: exactly one winner');

  // =================================================
  // 10. Same requestId across different sources.
  // =================================================

  await finishTestRun(winner.runId);
  await finishTestRun(dou.runId);

  const crossSourceInput = createInput('DJINNI');

  const countBeforeCollision = await prisma.scrapeRun.count();

  const crossSourceWinner = await assertRace(
    [
      crossSourceInput,

      {
        ...crossSourceInput,
        source: 'DOU',
      },
    ],

    'ACQUIRE_REQUEST_CONFLICT',
  );

  assert.equal(await prisma.scrapeRun.count(), countBeforeCollision + 1);

  assert.equal(
    await prisma.scrapeRun.count({
      where: {
        requestId: crossSourceInput.requestId,
      },
    }),
    1,
  );

  await finishTestRun(crossSourceWinner.runId);

  markPassed('Concurrent cross-source requestId collision');

  assert.equal(checks.length, 10);

  assert.equal(await prisma.job.count(), 0);

  console.log('\n=== LEASE ACQUISITION SUMMARY ===');

  console.table(checks);
} finally {
  try {
    if (databaseVerified && requestIds.size > 0) {
      await prisma.scrapeRun.deleteMany({
        where: {
          requestId: {
            in: [...requestIds],
          },
        },
      });
    }
  } finally {
    await app.close();
  }
}

console.log('\nATOMIC LEASE ACQUISITION VALIDATION: PASSED');
