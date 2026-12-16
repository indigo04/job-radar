// Verify lease ownership and HTTP error responses using local backend instances.
import 'reflect-metadata';

import assert from 'node:assert/strict';

import { randomUUID, randomBytes } from 'node:crypto';

import { NestFactory } from '@nestjs/core';

// ================================================
// Isolated database configuration.
// ================================================

assert.ok(process.env.DATABASE_URL, 'DATABASE_URL is missing');

const databaseUrl = new URL(process.env.DATABASE_URL);

assert.ok(['postgresql:', 'postgres:'].includes(databaseUrl.protocol));

assert.ok(
  ['localhost', '127.0.0.1'].includes(databaseUrl.hostname),
  'HTTP lease tests require local PostgreSQL',
);

assert.equal(databaseUrl.port, '5433');

assert.equal(databaseUrl.pathname, '/jobradar');

databaseUrl.pathname = '/jobradar_lease_test';

databaseUrl.search = '';

databaseUrl.searchParams.set('schema', 'public');

process.env.DATABASE_URL = databaseUrl.toString();

process.env.SCRAPE_LEASE_TTL_SECONDS = '300';
process.env.SCRAPE_LEASE_HEARTBEAT_SECONDS = '60';
process.env.SCRAPE_LEASE_MAX_LIFETIME_SECONDS = '1800';

// Test-only API key, independent of the real key.

const API_KEY = randomBytes(32).toString('hex');

process.env.INTERNAL_API_KEY = API_KEY;

const { AppModule } = await import('../dist/app.module.js');

const { PrismaService } = await import('../dist/prisma/prisma.service.js');

const { ScrapeRunLeaseService } =
  await import('../dist/internal-api/lease/scrape-run-lease.service.js');

const { INGESTION_LIMITS } =
  await import('../dist/internal-api/schemas/ingestion.limits.js');

const { readDatabaseTime } =
  await import('../dist/internal-api/lease/database-time.js');

const { hashLeaseToken } =
  await import('../dist/internal-api/lease/lease-token.js');

const apps = [];

const requestIds = new Set();

const checks = [];

let prisma;
let databaseVerified = false;

let sourceSnapshots = [];

const SOURCES = '/internal/sources';

const ACQUIRE = '/internal/scrape-runs/acquire';

/** Build the internal renewal route for a run ID. */
function heartbeatPath(runId) {
  return `/internal/scrape-runs/${runId}/heartbeat`;
}

/** Start an isolated Nest instance backed by the local validation database. */
async function createInstance() {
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

  return {
    app,

    prisma: app.get(PrismaService),

    leaseService: app.get(ScrapeRunLeaseService),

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

/** Send a request to the local test instance and collect the response for assertions. */
async function http(instance, method, path, body, authenticated = true) {
  const headers = {};

  if (authenticated) {
    headers.Authorization = `Bearer ${API_KEY}`;
  }

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(`${instance.baseUrl}${path}`, {
    method,
    headers,

    ...(body !== undefined
      ? {
          body: JSON.stringify(body),
        }
      : {}),

    signal: AbortSignal.timeout(25_000),
  });

  const data = await response.json();

  return {
    status: response.status,
    body: data,
    headers: response.headers,
  };
}

/** Compare the response status with the expected API outcome. */
function assertStatus(response, expectedStatus, expectedCode) {
  assert.equal(response.status, expectedStatus, 'Unexpected HTTP status');

  if (expectedCode !== undefined) {
    assert.equal(
      response.body.code,
      expectedCode,
      'Unexpected HTTP error code',
    );
  }
}

/** Request a source lease for the current test case. */
async function acquire(instance, input) {
  return http(instance, 'POST', ACQUIRE, input);
}

/** Exercise renewal with the supplied run identity and owner credentials. */
async function heartbeat(instance, runId, leaseToken) {
  return http(instance, 'POST', heartbeatPath(runId), {
    leaseToken,
  });
}

/** Read the stored execution record independently of the service response. */
async function getRun(id) {
  return prisma.scrapeRun.findUniqueOrThrow({
    where: { id },
  });
}

/** Read the persisted source state for post-transaction assertions. */
async function getSource(name) {
  return prisma.source.findUniqueOrThrow({
    where: { name },
  });
}

/** Acquire a lease and validate the successful HTTP response. */
async function acquireSuccess(instance, input) {
  const response = await acquire(instance, input);

  assertStatus(response, 200);

  assert.equal(response.body.replayed, false);

  assert.equal(response.body.source, input.source);

  assert.equal(response.body.requestId, input.requestId);

  assert.equal(response.headers.get('cache-control'), 'no-store');

  return response.body;
}

/** Close a test-owned run so subsequent scenarios can acquire the source. */
async function finishTestRun(runId) {
  // Test setup only.
  // Production completion is not implemented yet.

  const run = await getRun(runId);

  assert.ok(
    requestIds.has(run.requestId),
    'Cannot finalize a run outside this test',
  );

  assert.equal(run.status, 'RUNNING');

  const now = await readDatabaseTime(prisma);

  await prisma.scrapeRun.update({
    where: { id: runId },

    data: {
      status: 'FAILED',
      leaseExpiresAt: null,
      finishedAt: now,

      errorMessage: 'HTTP integration test setup',
    },
  });
}

/** Set deterministic timing boundaries for the test-owned run. */
async function setLeaseWindow(runId, ageSeconds, remainingSeconds) {
  const run = await getRun(runId);

  assert.ok(requestIds.has(run.requestId));

  assert.equal(run.status, 'RUNNING');

  const now = await readDatabaseTime(prisma);

  return prisma.scrapeRun.update({
    where: { id: runId },

    data: {
      startedAt: new Date(now.getTime() - ageSeconds * 1000),

      leaseExpiresAt: new Date(now.getTime() + remainingSeconds * 1000),
    },
  });
}

/** Check that a source has exactly one active owner. */
async function assertOneRunning(sourceName) {
  const source = await getSource(sourceName);

  assert.equal(
    await prisma.scrapeRun.count({
      where: {
        sourceId: source.id,
        status: 'RUNNING',
      },
    }),
    1,
  );
}

/** Check the winners and rejected requests of a concurrent acquisition. */
function assertRace(responses, expectedCode) {
  const winners = responses.filter((response) => response.status === 200);

  const losers = responses.filter((response) => response.status === 409);

  assert.equal(winners.length, 1);
  assert.equal(losers.length, 1);

  assertStatus(losers[0], 409, expectedCode);

  return winners[0].body;
}

try {
  // ==============================================
  // Initialize two independent applications.
  // ==============================================

  const A = await createInstance();
  const B = await createInstance();

  assert.notEqual(A.baseUrl, B.baseUrl);

  assert.notEqual(A.prisma, B.prisma);

  assert.notEqual(A.leaseService, B.leaseService);

  await verifyDatabase(A.prisma);
  await verifyDatabase(B.prisma);

  prisma = A.prisma;

  databaseVerified = true;

  assert.equal(
    await prisma.scrapeRun.count(),
    0,
    'Expected an empty test scrape_runs table',
  );

  assert.equal(await prisma.job.count(), 0);

  sourceSnapshots = await prisma.source.findMany();

  assert.equal(sourceSnapshots.length, 3);

  assert.equal((await getSource('DJINNI')).isEnabled, true);

  assert.equal((await getSource('DOU')).isEnabled, true);

  assert.equal((await getSource('JOBICO')).isEnabled, false);

  console.log('\n=== HTTP TEST INSTANCES ===');

  console.table([
    {
      instance: 'A',
      url: A.baseUrl,
      database: 'jobradar_lease_test',
    },
    {
      instance: 'B',
      url: B.baseUrl,
      database: 'jobradar_lease_test',
    },
  ]);

  // ==============================================
  // 1. Authentication on both instances.
  // ==============================================

  for (const instance of [A, B]) {
    assertStatus(await http(instance, 'GET', SOURCES, undefined, false), 401);

    assertStatus(
      await http(instance, 'POST', ACQUIRE, createInput(), false),
      401,
    );

    assertStatus(
      await http(
        instance,
        'POST',
        heartbeatPath(randomUUID()),
        {
          leaseToken: randomBytes(32).toString('hex'),
        },
        false,
      ),
      401,
    );
  }

  assert.equal(await prisma.scrapeRun.count(), 0);

  markPassed('Authentication enforced by both instances');

  // ==============================================
  // 2. Sources reflect shared database state.
  // ==============================================

  const [sourcesA, sourcesB] = await Promise.all([
    http(A, 'GET', SOURCES),
    http(B, 'GET', SOURCES),
  ]);

  assertStatus(sourcesA, 200);
  assertStatus(sourcesB, 200);

  assert.deepStrictEqual(sourcesA.body, sourcesB.body);

  assert.equal(sourcesA.body.sources.length, 3);

  assert.deepStrictEqual(
    sourcesA.body.sources
      .map((source) => ({
        name: source.name,
        isEnabled: source.isEnabled,
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    [
      {
        name: 'DJINNI',
        isEnabled: true,
      },
      {
        name: 'DOU',
        isEnabled: true,
      },
      {
        name: 'JOBICO',
        isEnabled: false,
      },
    ],
  );

  markPassed('Both instances expose identical Source state');

  // ==============================================
  // 3. Invalid payloads do not create runs.
  // ==============================================

  const invalidInput = {
    ...createInput(),
    requestId: 'invalid',
  };

  assertStatus(await acquire(A, invalidInput), 400, 'VALIDATION_FAILED');

  assertStatus(
    await acquire(B, {
      ...createInput(),
      leaseToken: 'invalid',
    }),
    400,
    'VALIDATION_FAILED',
  );

  assertStatus(
    await heartbeat(A, 'invalid', randomBytes(32).toString('hex')),
    400,
    'VALIDATION_FAILED',
  );

  assertStatus(await acquire(B, createInput('JOBICO')), 409, 'SOURCE_DISABLED');

  assert.equal(await prisma.scrapeRun.count(), 0);

  markPassed('Validation and disabled Source policy prevent writes');

  // ==============================================
  // 4. Concurrent acquire for the same source.
  // ==============================================

  const localInput = createInput('DJINNI', 'LOCAL');

  const actionsInput = createInput('DJINNI', 'GITHUB_ACTIONS');

  const concurrentAcquire = await Promise.all([
    acquire(A, localInput),

    acquire(B, actionsInput),
  ]);

  const winner = assertRace(concurrentAcquire, 'SOURCE_ALREADY_RUNNING');

  assert.equal(winner.replayed, false);

  assert.equal(await prisma.scrapeRun.count(), 1);

  await assertOneRunning('DJINNI');

  const winningInput = [localInput, actionsInput].find(
    (input) => input.requestId === winner.requestId,
  );

  assert.ok(winningInput);

  const storedWinner = await getRun(winner.runId);

  assert.equal(
    storedWinner.leaseTokenHash,
    hashLeaseToken(winningInput.leaseToken),
  );

  markPassed('Cross-instance concurrent acquire has exactly one winner');

  // ==============================================
  // 5. Different sources are independent.
  // ==============================================

  const dou = await acquireSuccess(B, createInput('DOU'));

  assert.equal(
    await prisma.scrapeRun.count({
      where: {
        status: 'RUNNING',
      },
    }),
    2,
  );

  await assertOneRunning('DJINNI');
  await assertOneRunning('DOU');

  await finishTestRun(winner.runId);
  await finishTestRun(dou.runId);

  markPassed('Different sources can execute independently');

  // ==============================================
  // 6. Concurrent idempotent acquire.
  // ==============================================

  const replayInput = createInput();

  const beforeReplay = await prisma.scrapeRun.count();

  const [replayA, replayB] = await Promise.all([
    acquire(A, replayInput),

    acquire(B, replayInput),
  ]);

  assertStatus(replayA, 200);
  assertStatus(replayB, 200);

  assert.equal(replayA.body.runId, replayB.body.runId);

  assert.equal(replayA.body.leaseExpiresAt, replayB.body.leaseExpiresAt);

  assert.deepStrictEqual(
    [replayA.body.replayed, replayB.body.replayed].sort(),
    [false, true],
  );

  assert.equal(await prisma.scrapeRun.count(), beforeReplay + 1);

  await finishTestRun(replayA.body.runId);

  markPassed('Concurrent idempotent requests create one ScrapeRun');

  // ==============================================
  // 7. Same requestId across different sources.
  // ==============================================

  const collisionInput = createInput('DJINNI');

  const beforeCollision = await prisma.scrapeRun.count();

  const collision = await Promise.all([
    acquire(A, collisionInput),

    acquire(B, {
      ...collisionInput,
      source: 'DOU',
    }),
  ]);

  const collisionWinner = assertRace(collision, 'ACQUIRE_REQUEST_CONFLICT');

  assert.equal(await prisma.scrapeRun.count(), beforeCollision + 1);

  assert.equal(
    await prisma.scrapeRun.count({
      where: {
        requestId: collisionInput.requestId,
      },
    }),
    1,
  );

  await finishTestRun(collisionWinner.runId);

  markPassed('Cross-instance global requestId collision rejected');

  // ==============================================
  // 8. Heartbeat through another instance.
  // ==============================================

  const heartbeatInput = createInput();

  const active = await acquireSuccess(A, heartbeatInput);

  const beforeHeartbeat = await setLeaseWindow(active.runId, 60, 240);

  const renewed = await heartbeat(B, active.runId, heartbeatInput.leaseToken);

  assertStatus(renewed, 200);

  assert.equal(renewed.body.runId, active.runId);

  assert.equal(renewed.body.heartbeatIntervalSeconds, 60);

  const afterHeartbeat = await getRun(active.runId);

  assert.ok(
    afterHeartbeat.leaseExpiresAt.getTime() >
      beforeHeartbeat.leaseExpiresAt.getTime(),
  );

  assert.equal(
    afterHeartbeat.leaseExpiresAt.toISOString(),
    renewed.body.leaseExpiresAt,
  );

  assert.deepStrictEqual(afterHeartbeat.startedAt, beforeHeartbeat.startedAt);

  markPassed('Lease acquired by A can be renewed through B');

  // ==============================================
  // 9. Concurrent cross-instance heartbeat.
  // ==============================================

  const heartbeats = await Promise.all([
    heartbeat(A, active.runId, heartbeatInput.leaseToken),

    heartbeat(B, active.runId, heartbeatInput.leaseToken),

    heartbeat(A, active.runId, heartbeatInput.leaseToken),
  ]);

  for (const response of heartbeats) {
    assertStatus(response, 200);
  }

  const latestExpiry = Math.max(
    ...heartbeats.map((response) => Date.parse(response.body.leaseExpiresAt)),
  );

  const afterConcurrent = await getRun(active.runId);

  assert.equal(afterConcurrent.leaseExpiresAt.getTime(), latestExpiry);

  assert.ok(latestExpiry >= afterHeartbeat.leaseExpiresAt.getTime());

  assert.equal(afterConcurrent.status, 'RUNNING');

  await assertOneRunning('DJINNI');

  markPassed('Concurrent cross-instance heartbeat preserves expiration');

  // ==============================================
  // 10. Expired heartbeat commits FAILED.
  // ==============================================

  await setLeaseWindow(active.runId, 600, -10);

  const expired = await heartbeat(B, active.runId, heartbeatInput.leaseToken);

  assertStatus(expired, 409, 'LEASE_EXPIRED');

  const expiredRun = await getRun(active.runId);

  assert.equal(expiredRun.status, 'FAILED');

  assert.equal(expiredRun.leaseExpiresAt, null);

  assert.ok(expiredRun.finishedAt instanceof Date);

  assert.equal(expiredRun.errorMessage, 'Lease expired before completion');

  assertStatus(
    await heartbeat(A, active.runId, heartbeatInput.leaseToken),
    409,
    'LEASE_INACTIVE',
  );

  markPassed('Expired heartbeat persists FAILED across HTTP instances');

  // ==============================================
  // 11. Concurrent recovery and new acquire.
  // ==============================================

  const oldInput = createInput();

  const oldRun = await acquireSuccess(A, oldInput);

  await setLeaseWindow(oldRun.runId, 600, -10);

  const replacementInput = createInput('DJINNI', 'GITHUB_ACTIONS');

  const [oldHeartbeat, replacementResponse] = await Promise.all([
    heartbeat(A, oldRun.runId, oldInput.leaseToken),

    acquire(B, replacementInput),
  ]);

  assertStatus(oldHeartbeat, 409);

  assert.ok(
    ['LEASE_EXPIRED', 'LEASE_INACTIVE'].includes(oldHeartbeat.body.code),
  );

  assertStatus(replacementResponse, 200);

  const replacement = replacementResponse.body;

  assert.notEqual(replacement.runId, oldRun.runId);

  const oldStored = await getRun(oldRun.runId);

  assert.equal(oldStored.status, 'FAILED');

  assert.equal(oldStored.leaseExpiresAt, null);

  assert.equal((await getRun(replacement.runId)).status, 'RUNNING');

  await assertOneRunning('DJINNI');

  markPassed('Concurrent recovery and acquisition preserve one active lease');

  // ==============================================
  // 12. Previous owner cannot mutate new lease.
  // ==============================================

  const replacementBefore = await getRun(replacement.runId);

  assertStatus(
    await heartbeat(A, oldRun.runId, oldInput.leaseToken),
    409,
    'LEASE_INACTIVE',
  );

  assertStatus(
    await heartbeat(A, replacement.runId, oldInput.leaseToken),
    403,
    'LEASE_TOKEN_INVALID',
  );

  assertStatus(await acquire(A, oldInput), 409, 'ACQUIRE_REQUEST_INACTIVE');

  assert.deepStrictEqual(await getRun(replacement.runId), replacementBefore);

  const validOwnerResponse = await heartbeat(
    A,
    replacement.runId,
    replacementInput.leaseToken,
  );

  assertStatus(validOwnerResponse, 200);

  await assertOneRunning('DJINNI');

  markPassed('Previous owner cannot mutate replacement lease');

  assert.equal(checks.length, 12);

  assert.equal(await prisma.job.count(), 0);

  console.log('\n=== HTTP LEASE VALIDATION SUMMARY ===');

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

      for (const source of sourceSnapshots) {
        await prisma.source.update({
          where: {
            id: source.id,
          },

          data: {
            lastAttemptAt: source.lastAttemptAt,

            lastSuccessAt: source.lastSuccessAt,

            isEnabled: source.isEnabled,

            updatedAt: source.updatedAt,
          },
        });
      }

      assert.equal(
        await prisma.scrapeRun.count(),
        0,
        'Test database was not cleaned',
      );

      assert.equal(await prisma.job.count(), 0);

      console.log('[PASS] Test database cleanup');
    }
  } finally {
    const closed = await Promise.allSettled(apps.map((app) => app.close()));

    const failures = closed.filter((result) => result.status === 'rejected');

    assert.equal(failures.length, 0, 'Failed to close test applications');
  }
}

console.log('\nFULL HTTP LEASE VALIDATION: PASSED');
