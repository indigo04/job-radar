// Verify ingestion over local HTTP and inspect committed state in the isolated test database.
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

import {
  API_KEY,
  assertBaselineRelations,
  assertReceipt,
  createAcquisition,
  createInstance,
  createPayload,
  enableJobico,
  extraJobId,
  extraSkill,
  fixtures,
  getRun,
  getSource,
  snapshotJobs,
  snapshotSkills,
  withIngestionFixture,
} from './ingestion-http-fixture.mjs';

const { readDatabaseTime } =
  await import('../dist/internal-api/lease/database-time.js');

const checks = [];
const initialCompletions = new Map();

/** Record a completed scenario after its assertions succeed. */
function pass(name) {
  checks.push({
    check: name,
    status: 'PASSED',
  });

  console.log(`[PASS] ${name}`);
}

// Wait for every concurrent operation to settle,
// including when one operation fails.

/** Start competing operations together to exercise transaction isolation. */
async function concurrently(operations) {
  const results = await Promise.allSettled(
    operations.map((operation) => Promise.resolve().then(operation)),
  );

  const failure = results.find((result) => result.status === 'rejected');

  if (failure) {
    throw failure.reason;
  }

  return results.map((result) => result.value);
}

/** Send a request to the local test instance and collect the response for assertions. */
async function http(instance, method, path, body) {
  const response = await fetch(`${instance.baseUrl}${path}`, {
    method,

    headers: {
      Authorization: `Bearer ${API_KEY}`,

      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },

    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),

    signal: AbortSignal.timeout(90_000),
  });

  return {
    status: response.status,
    body: await response.json(),
    headers: response.headers,
  };
}

/** Compare the response status with the expected API outcome. */
function assertStatus(response, status, code) {
  assert.equal(
    response.status,
    status,
    `Unexpected HTTP status; error code: ${response.body?.code ?? 'none'}`,
  );

  if (code !== undefined) {
    assert.equal(response.body.code, code);
  }
}

/** Request a source lease for the current test case. */
async function acquire(instance, source, trigger = 'MANUAL') {
  const input = createAcquisition(source, trigger);

  const response = await http(
    instance,
    'POST',
    '/internal/scrape-runs/acquire',
    input,
  );

  assertStatus(response, 200);

  assert.equal(response.body.replayed, false);
  assert.equal(response.body.source, source);
  assert.equal(response.body.requestId, input.requestId);

  return {
    input,
    run: response.body,
  };
}

/** Exercise renewal with the supplied run identity and owner credentials. */
async function heartbeat(instance, execution) {
  return http(
    instance,
    'POST',
    `/internal/scrape-runs/${execution.run.runId}/heartbeat`,
    {
      leaseToken: execution.input.leaseToken,
    },
  );
}

/** Submit the test result to the local completion endpoint. */
async function complete(instance, execution, payload) {
  return http(
    instance,
    'POST',
    `/internal/scrape-runs/${execution.run.runId}/complete`,
    payload,
  );
}

/** Check HTTP-only response metadata before verifying the persisted receipt. */
async function assertCommitted(
  response,
  execution,
  payload,
  created,
  updated,
  skipped,
) {
  assertStatus(response, 200);

  assert.equal(response.headers.get('cache-control'), 'no-store');
  await assertReceipt(
    response.body,
    execution,
    payload,
    created,
    updated,
    skipped,
  );
}

await withIngestionFixture(async (A) => {
  const { prisma } = A;
  const B = await createInstance();

  assert.notEqual(A.baseUrl, B.baseUrl);
  assert.notEqual(A.prisma, B.prisma);
  assert.notEqual(A.ingestion, B.ingestion);
  assert.notEqual(A.persistence, B.persistence);

  await enableJobico();

  console.log('\n=== HTTP INGESTION INSTANCES ===');

  console.table([
    { instance: 'A', url: A.baseUrl },
    { instance: 'B', url: B.baseUrl },
  ]);

  // ==============================================
  // 1. Full HTTP lifecycle for all baseline jobs.
  // ==============================================

  const sourceList = await http(A, 'GET', '/internal/sources');

  assertStatus(sourceList, 200);

  assert.equal(sourceList.body.sources.length, 3);

  assert.ok(sourceList.body.sources.every((source) => source.isEnabled));

  const initial = await concurrently([
    () => acquire(A, 'DJINNI', 'LOCAL'),
    () => acquire(B, 'DOU', 'GITHUB_ACTIONS'),
    () => acquire(A, 'JOBICO', 'MANUAL'),
  ]);

  for (const execution of initial) {
    const response = await heartbeat(B, execution);

    assertStatus(response, 200);

    assert.equal(response.body.runId, execution.run.runId);
  }

  const initialPayloads = initial.map((execution) =>
    createPayload(execution, fixtures.get(execution.input.source)),
  );

  const initialResponses = await concurrently([
    () => complete(B, initial[0], initialPayloads[0]),
    () => complete(A, initial[1], initialPayloads[1]),
    () => complete(B, initial[2], initialPayloads[2]),
  ]);

  for (let index = 0; index < initial.length; index++) {
    const execution = initial[index];
    const payload = initialPayloads[index];
    const response = initialResponses[index];

    await assertCommitted(
      response,
      execution,
      payload,
      payload.result.jobs.length,
      0,
      0,
    );

    initialCompletions.set(execution.input.source, {
      execution,
      payload,
      response: response.body,
    });
  }

  assert.equal(await prisma.job.count(), 575);
  assert.equal(await prisma.scrapeRun.count(), 3);

  pass('Full HTTP lifecycle completed all 575 baseline vacancies');

  // ==============================================
  // 2. Shared skill dictionary.
  // ==============================================

  await assertBaselineRelations();

  assert.equal(await prisma.skill.count(), 142);

  pass(
    'Concurrent cross-source ingestion preserves 142 skills and 1152 relations',
  );

  // ==============================================
  // 3. Concurrent identical completion requests.
  // ==============================================

  const duplicate = await acquire(A, 'DJINNI');

  const duplicatePayload = createPayload(duplicate, fixtures.get('DJINNI'));

  const duplicateResponses = await concurrently([
    () => complete(A, duplicate, duplicatePayload),
    () => complete(B, duplicate, duplicatePayload),
  ]);

  for (const response of duplicateResponses) {
    assertStatus(response, 200);
  }

  assert.deepStrictEqual(
    duplicateResponses.map((response) => response.body.replayed).sort(),
    [false, true],
  );

  const firstCompletion = duplicateResponses.find(
    (response) => response.body.replayed === false,
  );

  const replayCompletion = duplicateResponses.find(
    (response) => response.body.replayed === true,
  );

  await assertCommitted(firstCompletion, duplicate, duplicatePayload, 0, 0, 60);

  assert.deepStrictEqual(replayCompletion.body, {
    ...firstCompletion.body,
    replayed: true,
  });

  assert.equal(await prisma.scrapeRun.count(), 4);
  assert.equal(await prisma.job.count(), 575);

  pass('Concurrent identical completions produce one commit and one replay');

  // ==============================================
  // 4. Concurrent conflicting completion payloads.
  // ==============================================

  const conflict = await acquire(B, 'DOU');

  const conflictPayloads = [
    createPayload(conflict, fixtures.get('DOU')),

    createPayload(conflict, fixtures.get('DOU'), { durationMs: 999 }),
  ];

  const conflictResponses = await concurrently([
    () => complete(A, conflict, conflictPayloads[0]),
    () => complete(B, conflict, conflictPayloads[1]),
  ]);

  const winnerIndex = conflictResponses.findIndex(
    (response) => response.status === 200,
  );

  assert.notEqual(winnerIndex, -1);

  const loserIndex = 1 - winnerIndex;

  assertStatus(conflictResponses[loserIndex], 409, 'COMPLETION_CONFLICT');

  await assertCommitted(
    conflictResponses[winnerIndex],
    conflict,
    conflictPayloads[winnerIndex],
    0,
    0,
    21,
  );

  const winningReplay = await complete(
    B,
    conflict,
    conflictPayloads[winnerIndex],
  );

  assertStatus(winningReplay, 200);

  assert.deepStrictEqual(winningReplay.body, {
    ...conflictResponses[winnerIndex].body,
    replayed: true,
  });

  assert.equal(await prisma.scrapeRun.count(), 5);

  pass(
    'Concurrent conflicting completions produce one commit and one conflict',
  );

  // ==============================================
  // 5. New executions with unchanged snapshots.
  // ==============================================

  const repeatedJobico = await acquire(A, 'JOBICO');

  const repeatedJobicoPayload = createPayload(
    repeatedJobico,
    fixtures.get('JOBICO'),
  );

  const repeatedJobicoResponse = await complete(
    B,
    repeatedJobico,
    repeatedJobicoPayload,
  );

  await assertCommitted(
    repeatedJobicoResponse,
    repeatedJobico,
    repeatedJobicoPayload,
    0,
    0,
    494,
  );

  const repeatedResults = [
    firstCompletion.body,
    conflictResponses[winnerIndex].body,
    repeatedJobicoResponse.body,
  ];

  const totals = repeatedResults.reduce(
    (sum, result) => ({
      created: sum.created + result.persistence.jobsCreated,
      updated: sum.updated + result.persistence.jobsUpdated,
      skipped: sum.skipped + result.persistence.jobsSkipped,
    }),

    {
      created: 0,
      updated: 0,
      skipped: 0,
    },
  );

  assert.deepStrictEqual(totals, {
    created: 0,
    updated: 0,
    skipped: 575,
  });

  await assertBaselineRelations();

  assert.equal(await prisma.scrapeRun.count(), 6);

  pass('New executions classify all 575 baseline jobs as unchanged');

  // ==============================================
  // 6. Replay after a newer lease was acquired.
  // ==============================================

  const active = await acquire(B, 'DJINNI');

  const old = initialCompletions.get('DJINNI');

  const activeBefore = await getRun(active.run.runId);
  const oldBefore = await getRun(old.execution.run.runId);
  const sourceBefore = await getSource('DJINNI');
  const jobsBeforeReplay = await snapshotJobs();

  const historicalReplay = await complete(A, old.execution, old.payload);

  assertStatus(historicalReplay, 200);

  assert.deepStrictEqual(historicalReplay.body, {
    ...old.response,
    replayed: true,
  });

  assert.deepStrictEqual(await getRun(active.run.runId), activeBefore);

  assert.deepStrictEqual(await getRun(old.execution.run.runId), oldBefore);

  assert.deepStrictEqual(await getSource('DJINNI'), sourceBefore);

  assert.deepStrictEqual(await snapshotJobs(), jobsBeforeReplay);

  pass('Historical completion replay does not mutate a newer lease');
  // ==============================================
  // 7. Lease expires during actual persistence.
  // ==============================================

  const original = fixtures.get('DJINNI')[0];

  const expiringPayload = createPayload(active, [
    {
      ...original,
      externalId: extraJobId,
      skills: [extraSkill],
    },
  ]);

  const jobsBeforeExpiry = await snapshotJobs();
  const skillsBeforeExpiry = await snapshotSkills();
  const sourceBeforeExpiry = await getSource('DJINNI');

  // Shorten the existing lease for this test only.

  const databaseNow = await readDatabaseTime(prisma);

  const expiresAt = new Date(databaseNow.getTime() + 8000);

  await prisma.scrapeRun.update({
    where: {
      id: active.run.runId,
    },

    data: {
      leaseExpiresAt: expiresAt,
    },
  });

  const runBeforeExpiry = await getRun(active.run.runId);

  const originalPersist = A.persistence.persist;

  let reachedPersistence = false;

  A.persistence.persist = async function (...args) {
    // Execute real Job and Skill persistence.

    const result = await originalPersist.apply(this, args);

    const tx = args[0];

    assert.equal(result.jobsCreated, 1);

    const inserted = await tx.job.findUniqueOrThrow({
      where: {
        sourceId_externalId: {
          sourceId: sourceBeforeExpiry.id,
          externalId: extraJobId,
        },
      },

      include: {
        skills: true,
      },
    });

    assert.deepStrictEqual(
      inserted.skills.map((skill) => skill.name),
      [extraSkill],
    );

    assert.equal(await tx.job.count(), 576);
    assert.equal(await tx.skill.count(), 143);

    reachedPersistence = true;

    // Let the real database clock reach the lease expiry.

    const now = await readDatabaseTime(tx);

    const remainingMs = Math.max(0, expiresAt.getTime() - now.getTime() + 100);

    await delay(remainingMs);

    const afterDelay = await readDatabaseTime(tx);

    assert.ok(
      afterDelay.getTime() >= expiresAt.getTime(),
      'Database clock has not reached lease expiration',
    );

    return result;
  };

  try {
    const expiredResponse = await complete(A, active, expiringPayload);

    assertStatus(expiredResponse, 409, 'LEASE_EXPIRED');
  } finally {
    A.persistence.persist = originalPersist;
  }

  assert.equal(
    reachedPersistence,
    true,
    'Lease expired before persistence was reached',
  );

  // All writes performed inside the transaction
  // must have been rolled back.

  assert.deepStrictEqual(await snapshotJobs(), jobsBeforeExpiry);

  assert.deepStrictEqual(await snapshotSkills(), skillsBeforeExpiry);

  assert.deepStrictEqual(await getSource('DJINNI'), sourceBeforeExpiry);

  assert.deepStrictEqual(await getRun(active.run.runId), runBeforeExpiry);

  const expiredRun = await getRun(active.run.runId);

  // Existing lazy recovery policy:
  // the rolled-back run is still RUNNING.

  assert.equal(expiredRun.status, 'RUNNING');
  assert.equal(expiredRun.completionHash, null);
  assert.equal(expiredRun.finishedAt, null);

  assert.ok(
    expiredRun.leaseExpiresAt.getTime() <=
      (await readDatabaseTime(prisma)).getTime(),
  );

  await assertBaselineRelations();

  pass(
    'Lease expiration during persistence rolls back jobs, skills and run state',
  );

  // ==============================================
  // 8. Recovery and stale owner fencing.
  // ==============================================

  const replacement = await acquire(B, 'DJINNI', 'GITHUB_ACTIONS');

  assert.notEqual(replacement.run.runId, active.run.runId);

  const recoveredOldRun = await getRun(active.run.runId);

  assert.equal(recoveredOldRun.status, 'FAILED');
  assert.equal(recoveredOldRun.completionHash, null);
  assert.equal(recoveredOldRun.leaseExpiresAt, null);

  assert.equal(recoveredOldRun.errorMessage, 'Lease expired before completion');

  assert.ok(recoveredOldRun.finishedAt instanceof Date);

  const replacementBefore = await getRun(replacement.run.runId);

  const jobsBeforeStale = await snapshotJobs();
  const skillsBeforeStale = await snapshotSkills();
  const sourceBeforeStale = await getSource('DJINNI');

  // The old owner cannot submit its expired payload.

  assertStatus(
    await complete(A, active, expiringPayload),
    409,
    'LEASE_INACTIVE',
  );

  // The old token cannot authorize the new run.

  assertStatus(
    await complete(A, replacement, {
      ...expiringPayload,
      leaseToken: active.input.leaseToken,
    }),
    403,
    'LEASE_TOKEN_INVALID',
  );

  assert.deepStrictEqual(
    await getRun(replacement.run.runId),
    replacementBefore,
  );

  assert.deepStrictEqual(await getRun(active.run.runId), recoveredOldRun);

  assert.deepStrictEqual(await snapshotJobs(), jobsBeforeStale);

  assert.deepStrictEqual(await snapshotSkills(), skillsBeforeStale);

  assert.deepStrictEqual(await getSource('DJINNI'), sourceBeforeStale);

  assert.equal(
    await prisma.scrapeRun.count({
      where: {
        sourceId: sourceBeforeStale.id,
        status: 'RUNNING',
      },
    }),
    1,
  );

  pass(
    'Recovered lease rejects stale completion without modifying replacement',
  );

  // ==============================================
  // 9. HTTP PARTIAL and FAILED execution results.
  // ==============================================

  const previousSuccessAt = (await getSource('DJINNI')).lastSuccessAt;

  const modifiedJob = {
    ...original,

    title: 'HTTP integration test updated vacancy',

    skills: [],
  };

  const partialPayload = createPayload(replacement, [modifiedJob], {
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
        message: 'Invalid integration test vacancy',
        rawIndex: 1,
      },
    ],
  });

  const partialResponse = await complete(A, replacement, partialPayload);

  await assertCommitted(partialResponse, replacement, partialPayload, 0, 1, 0);

  assert.equal(partialResponse.body.status, 'PARTIAL');

  assert.deepStrictEqual(
    (await getSource('DJINNI')).lastSuccessAt,
    previousSuccessAt,
  );

  const updatedJob = await prisma.job.findUniqueOrThrow({
    where: {
      sourceId_externalId: {
        sourceId: sourceBeforeStale.id,
        externalId: original.externalId,
      },
    },

    include: {
      skills: true,
    },
  });

  assert.equal(updatedJob.title, modifiedJob.title);
  assert.equal(updatedJob.skills.length, 0);

  assert.equal(await prisma.job.count(), 575);
  assert.equal(await prisma.skill.count(), 142);

  const failed = await acquire(B, 'DJINNI');

  const jobsBeforeFailure = await snapshotJobs();
  const skillsBeforeFailure = await snapshotSkills();

  const failedPayload = createPayload(failed, [], {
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
        code: 'HTTP_RATE_LIMITED',
        message: 'Integration test rate limit',
        httpStatus: 429,
      },
    ],
  });

  const failedResponse = await complete(A, failed, failedPayload);

  await assertCommitted(failedResponse, failed, failedPayload, 0, 0, 0);

  assert.equal(failedResponse.body.status, 'FAILED');

  const failedRun = await getRun(failed.run.runId);

  assert.equal(failedRun.errorMessage, 'Scraper execution failed');

  const failedReplay = await complete(B, failed, failedPayload);

  assertStatus(failedReplay, 200);

  assert.deepStrictEqual(failedReplay.body, {
    ...failedResponse.body,
    replayed: true,
  });

  assert.deepStrictEqual(await snapshotJobs(), jobsBeforeFailure);

  assert.deepStrictEqual(await snapshotSkills(), skillsBeforeFailure);

  assert.deepStrictEqual(
    (await getSource('DJINNI')).lastSuccessAt,
    previousSuccessAt,
  );

  assert.equal(
    await prisma.scrapeRun.count({
      where: {
        status: 'RUNNING',
      },
    }),
    0,
  );

  assert.equal(await prisma.scrapeRun.count(), 9);
  assert.equal(await prisma.notification.count(), 0);

  pass('PARTIAL and FAILED execution results complete successfully over HTTP');
});
pass('Test database cleanup and Source metadata restoration');

assert.equal(checks.length, 10);

console.log('\n=== FULL HTTP INGESTION SUMMARY ===');

console.table(checks);

console.log('\nFULL HTTP INGESTION VALIDATION: PASSED');
