// Exercise renewal and expiry against the test database clock.
import 'reflect-metadata';

import assert from 'node:assert/strict';

import { randomUUID, randomBytes } from 'node:crypto';

import { NestFactory } from '@nestjs/core';

// =================================================
// Isolated test database configuration.
// =================================================

assert.ok(process.env.DATABASE_URL, 'DATABASE_URL is missing');

const databaseUrl = new URL(process.env.DATABASE_URL);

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

const { AppModule } = await import('../dist/app.module.js');

const { PrismaService } = await import('../dist/prisma/prisma.service.js');

const { ScrapeRunLeaseService } =
  await import('../dist/internal-api/lease/scrape-run-lease.service.js');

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
let sourceSnapshot;

/** Create a lease request with fresh test credentials and optional overrides. */
function createInput() {
  const requestId = randomUUID();

  requestIds.add(requestId);

  return {
    requestId,

    source: 'DJINNI',

    trigger: 'MANUAL',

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

/** Request a source lease for the current test case. */
async function acquire() {
  const input = createInput();

  const run = await service.acquire(input);

  return {
    input,
    run,
  };
}

/** Exercise renewal with the supplied run identity and owner credentials. */
function heartbeat(execution) {
  return service.heartbeat(execution.run.runId, {
    leaseToken: execution.input.leaseToken,
  });
}

/** Read the stored execution record independently of the service response. */
async function getRun(id) {
  return prisma.scrapeRun.findUniqueOrThrow({
    where: { id },
  });
}

/** Read the persisted source state for post-transaction assertions. */
async function getSource() {
  return prisma.source.findUniqueOrThrow({
    where: {
      name: 'DJINNI',
    },
  });
}

/** Check the exception status and stable error code. */
function assertApiError(error, status, codes) {
  assert.equal(error.getStatus?.(), status);

  const actualCode = error.getResponse?.()?.code;

  assert.ok(
    [].concat(codes).includes(actualCode),
    `Unexpected error code: ${actualCode}`,
  );
}

/** Verify that an operation rejects with the expected API failure. */
async function expectApiError(operation, status, codes) {
  await assert.rejects(operation, (error) => {
    assertApiError(error, status, codes);

    return true;
  });
}

// Test setup only.
// Simulate elapsed time without sleeping.

/** Set deterministic timing boundaries for the test-owned run. */
async function setLeaseWindow(runId, ageSeconds, remainingSeconds) {
  const now = await readDatabaseTime(prisma);

  return prisma.scrapeRun.update({
    where: {
      id: runId,
    },

    data: {
      startedAt: new Date(now.getTime() - ageSeconds * 1000),

      leaseExpiresAt: new Date(now.getTime() + remainingSeconds * 1000),
    },
  });
}

/** Verify that a failed run released its lease and recorded its terminal state. */
async function assertFailedRun(runId, errorMessage) {
  const run = await getRun(runId);

  assert.equal(run.status, 'FAILED');
  assert.equal(run.leaseExpiresAt, null);

  assert.ok(run.finishedAt instanceof Date);

  assert.ok(run.finishedAt.getTime() >= run.startedAt.getTime());

  assert.equal(run.errorMessage, errorMessage);

  assert.equal(run.completionHash, null);

  assert.equal(run.jobsFetched, null);
  assert.equal(run.jobsNormalized, 0);

  return run;
}

try {
  // ===============================================
  // Verify the database before any writes.
  // ===============================================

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

  databaseVerified = true;

  assert.equal(
    await prisma.scrapeRun.count(),
    0,
    'Expected an empty test scrape_runs table',
  );

  assert.equal(await prisma.job.count(), 0);

  sourceSnapshot = await getSource();

  assert.equal(
    sourceSnapshot.isEnabled,
    true,
    'DJINNI must be enabled in the test database',
  );

  // ===============================================
  // 1. Renew an active lease.
  // ===============================================

  const first = await acquire();

  const before = await setLeaseWindow(first.run.runId, 60, 240);

  const sourceBefore = await getSource();

  const timeBefore = await readDatabaseTime(prisma);

  const renewed = await heartbeat(first);

  const timeAfter = await readDatabaseTime(prisma);

  const after = await getRun(first.run.runId);

  assert.equal(renewed.runId, first.run.runId);

  assert.equal(renewed.heartbeatIntervalSeconds, 60);

  assert.equal(after.status, 'RUNNING');

  assert.equal(after.leaseExpiresAt.toISOString(), renewed.leaseExpiresAt);

  assert.ok(after.leaseExpiresAt.getTime() > before.leaseExpiresAt.getTime());

  assert.ok(after.leaseExpiresAt.getTime() >= timeBefore.getTime() + 300_000);

  assert.ok(after.leaseExpiresAt.getTime() <= timeAfter.getTime() + 300_000);

  assert.deepStrictEqual(after.startedAt, before.startedAt);

  assert.equal(after.leaseTokenHash, before.leaseTokenHash);

  assert.deepStrictEqual(await getSource(), sourceBefore);

  markPassed('Active lease renewed without changing Source metadata');

  // ===============================================
  // 2. Reject incorrect lease token.
  // ===============================================

  const beforeInvalidToken = await getRun(first.run.runId);

  await expectApiError(
    () =>
      service.heartbeat(first.run.runId, {
        leaseToken: randomBytes(32).toString('hex'),
      }),
    403,
    'LEASE_TOKEN_INVALID',
  );

  assert.deepStrictEqual(await getRun(first.run.runId), beforeInvalidToken);

  markPassed('Invalid lease token rejected without mutation');

  // ===============================================
  // 3. Reject unknown run ID.
  // ===============================================

  await expectApiError(
    () =>
      service.heartbeat(randomUUID(), {
        leaseToken: first.input.leaseToken,
      }),
    404,
    'SCRAPE_RUN_NOT_FOUND',
  );

  markPassed('Unknown scrape run rejected');

  // ===============================================
  // 4. Concurrent heartbeat requests.
  // ===============================================

  const concurrent = await Promise.all([
    heartbeat(first),
    heartbeat(first),
    heartbeat(first),
  ]);

  const afterConcurrent = await getRun(first.run.runId);

  const expirations = concurrent.map((result) =>
    Date.parse(result.leaseExpiresAt),
  );

  assert.equal(afterConcurrent.status, 'RUNNING');

  assert.equal(
    afterConcurrent.leaseExpiresAt.getTime(),
    Math.max(...expirations),
  );

  assert.ok(
    afterConcurrent.leaseExpiresAt.getTime() >= after.leaseExpiresAt.getTime(),
  );

  assert.equal(await prisma.scrapeRun.count(), 1);

  assert.deepStrictEqual(afterConcurrent.startedAt, before.startedAt);

  markPassed('Concurrent heartbeats preserve monotonic expiration');

  // ===============================================
  // 5. Expired lease recovery.
  // ===============================================

  const expiredBefore = await setLeaseWindow(first.run.runId, 600, -10);

  // An invalid owner must not finalize the run.

  await expectApiError(
    () =>
      service.heartbeat(first.run.runId, {
        leaseToken: randomBytes(32).toString('hex'),
      }),
    403,
    'LEASE_TOKEN_INVALID',
  );

  assert.deepStrictEqual(await getRun(first.run.runId), expiredBefore);

  await expectApiError(() => heartbeat(first), 409, 'LEASE_EXPIRED');

  const expired = await assertFailedRun(
    first.run.runId,
    'Lease expired before completion',
  );

  // Verify that FAILED was committed despite HTTP 409.

  await expectApiError(() => heartbeat(first), 409, 'LEASE_INACTIVE');

  assert.deepStrictEqual(await getRun(first.run.runId), expired);

  markPassed('Expired lease finalized and cannot be revived');

  // ===============================================
  // 6. Maximum lifetime cap.
  // ===============================================

  const capped = await acquire();

  const nearDeadline = await setLeaseWindow(capped.run.runId, 1700, 50);

  const cappedResult = await heartbeat(capped);

  const expectedDeadline = nearDeadline.startedAt.getTime() + 1_800_000;

  assert.equal(Date.parse(cappedResult.leaseExpiresAt), expectedDeadline);

  const cappedRun = await getRun(capped.run.runId);

  assert.equal(cappedRun.leaseExpiresAt.getTime(), expectedDeadline);

  markPassed('Heartbeat capped at absolute maximum lifetime');

  // ===============================================
  // 7. Absolute deadline reached.
  // ===============================================

  await setLeaseWindow(capped.run.runId, 1810, 60);

  // leaseExpiresAt is in the future,
  // but the hard deadline has passed.

  await expectApiError(() => heartbeat(capped), 409, 'LEASE_EXPIRED');

  await assertFailedRun(capped.run.runId, 'Lease expired before completion');

  markPassed('Hard deadline overrides future lease expiration');

  // ===============================================
  // 8. Source disabled during execution.
  // ===============================================

  const disabled = await acquire();

  await prisma.source.update({
    where: {
      id: sourceSnapshot.id,
    },

    data: {
      isEnabled: false,
    },
  });

  const disabledSource = await getSource();

  try {
    await expectApiError(() => heartbeat(disabled), 409, 'SOURCE_DISABLED');

    await assertFailedRun(
      disabled.run.runId,
      'Source disabled during execution',
    );

    assert.deepStrictEqual(await getSource(), disabledSource);
  } finally {
    await prisma.source.update({
      where: {
        id: sourceSnapshot.id,
      },

      data: {
        isEnabled: true,
      },
    });
  }

  markPassed('Disabling Source terminates its active lease');

  // ===============================================
  // 9. Old heartbeat after lease replacement.
  // ===============================================

  const old = await acquire();

  await setLeaseWindow(old.run.runId, 600, -10);

  const replacement = await acquire();

  assert.notEqual(old.run.runId, replacement.run.runId);

  await assertFailedRun(old.run.runId, 'Lease expired before completion');

  const replacementBefore = await getRun(replacement.run.runId);

  await expectApiError(() => heartbeat(old), 409, 'LEASE_INACTIVE');

  // A valid token for the old run must not
  // grant access to the replacement.

  await expectApiError(
    () =>
      service.heartbeat(replacement.run.runId, {
        leaseToken: old.input.leaseToken,
      }),
    403,
    'LEASE_TOKEN_INVALID',
  );

  assert.deepStrictEqual(
    await getRun(replacement.run.runId),
    replacementBefore,
  );

  markPassed('Old owner cannot modify replacement lease');

  // ===============================================
  // 10. Concurrent heartbeat and new acquisition.
  // ===============================================

  await setLeaseWindow(replacement.run.runId, 600, -10);

  const nextInput = createInput();

  const [heartbeatResult, acquireResult] = await Promise.allSettled([
    heartbeat(replacement),

    service.acquire(nextInput),
  ]);

  assert.equal(heartbeatResult.status, 'rejected');

  assertApiError(heartbeatResult.reason, 409, [
    'LEASE_EXPIRED',
    'LEASE_INACTIVE',
  ]);

  assert.equal(acquireResult.status, 'fulfilled');

  const nextRun = await getRun(acquireResult.value.runId);

  assert.equal(nextRun.status, 'RUNNING');

  await assertFailedRun(
    replacement.run.runId,
    'Lease expired before completion',
  );

  assert.equal(
    await prisma.scrapeRun.count({
      where: {
        sourceId: sourceSnapshot.id,
        status: 'RUNNING',
      },
    }),
    1,
  );

  markPassed(
    'Concurrent expired heartbeat and acquire preserve one active lease',
  );

  assert.equal(checks.length, 10);

  assert.equal(await prisma.job.count(), 0);

  console.log('\n=== LEASE HEARTBEAT SUMMARY ===');

  console.table(checks);
} finally {
  try {
    if (databaseVerified) {
      if (requestIds.size > 0) {
        await prisma.scrapeRun.deleteMany({
          where: {
            requestId: {
              in: [...requestIds],
            },
          },
        });
      }

      if (sourceSnapshot) {
        await prisma.source.update({
          where: {
            id: sourceSnapshot.id,
          },

          data: {
            isEnabled: sourceSnapshot.isEnabled,

            lastAttemptAt: sourceSnapshot.lastAttemptAt,

            lastSuccessAt: sourceSnapshot.lastSuccessAt,

            updatedAt: sourceSnapshot.updatedAt,
          },
        });
      }
    }
  } finally {
    await app.close();
  }
}

console.log('\nLEASE HEARTBEAT VALIDATION: PASSED');
