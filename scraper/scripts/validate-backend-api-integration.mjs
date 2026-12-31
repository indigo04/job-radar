// Exercise the compiled scraper module over loopback HTTP against the real backend.
import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';

import { ScraperModule } from '../dist/scraper/scraper.module.js';
import { ScraperService } from '../dist/scraper/scraper.service.js';
import { AdapterRegistryService } from '../dist/adapters/adapter-registry.service.js';
import { BackendApiClientService } from '../dist/backend-api/backend-api-client.service.js';
import { BackendApiTransportService } from '../dist/backend-api/backend-api-transport.service.js';
import { BackendApiError } from '../dist/backend-api/backend-api.errors.js';
import {
  API_KEY,
  assertBaselineRelations,
  assertReceipt,
  createAcquisition,
  createPayload,
  enableJobico,
  fixtures,
  getRun,
  getSource,
  snapshotJobs,
  trackAcquisition,
  withIngestionFixture,
} from '../../backend/scripts/ingestion-http-fixture.mjs';

/** Give each client its own configuration without changing the server's credentials. */
async function withClient(baseUrl, apiKey, validate) {
  const context = await Test.createTestingModule({
    imports: [ScraperModule],
  })
    .overrideProvider(ConfigService)
    .useValue(
      new ConfigService({
        API_URL: baseUrl,
        INTERNAL_API_KEY: apiKey,
        SCRAPER_API_TIMEOUT_MS: '15000',
        SCRAPER_API_COMPLETION_TIMEOUT_MS: '90000',
        SCRAPER_ENABLED_SOURCES: [...fixtures.keys()].join(','),
        SCRAPER_SCHEDULER_ENABLED: 'false',
        SCRAPE_INTERVAL_MINUTES: '15',
      }),
    )
    .compile();
  try {
    await validate(context.get(BackendApiClientService), context);
  } finally {
    await context.close();
  }
}

/** Replace only external website requests. Keep production normalization and HTTP. */
function useOfflineProviders(context) {
  const registry = context.get(AdapterRegistryService);
  for (const source of registry.getSources()) {
    const file = new URL(
      `../diagnostics/jobico-final-baseline/${source.toLowerCase()}-raw.json`,
      import.meta.url,
    );
    registry.withAdapter(source, (adapter) => {
      adapter.fetchJobs = async () => JSON.parse(readFileSync(file, 'utf8'));
    });
  }
}

/** Observe real acquisitions for scoped cleanup and check the committed pipeline runs. */
async function checkPipeline(scraper, client, trigger, initial) {
  const leases = new Map();
  const original = client.acquire;
  client.acquire = async (input) => {
    trackAcquisition(input.requestId);
    const lease = await original.call(client, input);
    leases.set(input.source, lease.runId);
    return lease;
  };
  try {
    const result = await scraper.execute({
      sources: [...fixtures.keys()],
      trigger,
    });
    assert.equal(result.status, 'SUCCESS');
    assert.equal(result.counts.jobs.normalized, 575);
    assert.equal(leases.size, fixtures.size);
    for (const item of result.sourceResults) {
      const jobs = fixtures.get(item.source);
      assert.deepEqual(JSON.parse(JSON.stringify(item.jobs)), jobs);
      const stored = await getRun(leases.get(item.source));
      assert.equal(stored.trigger, trigger);
      assert.equal(stored.status, 'SUCCESS');
      assert.equal(stored.jobsCreated, initial ? jobs.length : 0);
      assert.equal(stored.jobsUpdated, 0);
      assert.equal(stored.jobsSkipped, initial ? 0 : jobs.length);
      assert.equal(stored.leaseExpiresAt, null);
    }
    await assertBaselineRelations();
    console.log(
      '[PASS]',
      trigger,
      'pipeline processed 575 raw records through PostgreSQL',
    );
  } finally {
    client.acquire = original;
  }
}

/** Discard one real acquisition and completion response after each transaction commits. */
async function checkLostReplies(context, collect) {
  const transport = context.get(BackendApiTransportService);
  const send = transport.request;
  const firstReplies = new Map();
  const replayed = new Set();
  transport.request = async function (request, schema) {
    const reply = await send.call(this, request, schema);
    const operation = request.operation;
    if (!['acquire', 'complete'].includes(operation) || replayed.has(operation))
      return reply;
    if (!firstReplies.has(operation)) {
      assert.equal(reply.replayed, false);
      firstReplies.set(operation, reply);
      throw new BackendApiError({ kind: 'NETWORK' });
    }
    assert.deepEqual(reply, { ...firstReplies.get(operation), replayed: true });
    replayed.add(operation);
    return reply;
  };
  try {
    await collect();
    assert.deepEqual(replayed, new Set(['acquire', 'complete']));
    console.log(
      '[PASS] Lost acquisition and completion replies replay the same committed run',
    );
  } finally {
    transport.request = send;
  }
}

/** Require a typed server rejection rather than a local validation or network error. */
async function expectHttp(request, status, code) {
  await assert.rejects(request, (error) => {
    assert.ok(error instanceof BackendApiError);
    assert.deepEqual(error.failure, { kind: 'HTTP', status, code });
    return true;
  });
}

/** Compare the public registry, including nullable timestamps, with committed rows. */
async function checkRegistry(client) {
  const { sources } = await client.getSources();
  for (const name of [
    'DOU',
    'DJINNI',
    'ROBOTA_UA',
    'JOBICO',
    'ASHBY_WEB3',
    'LEVER_WEB3',
    'CAREERS',
    'WEB3_CAREER',
    'FIND_WEB3',
  ]) {
    assert.deepEqual(await client.duePublications(name), { targets: [] });
  }
  assert.deepEqual(
    await client.reportPublications({
      source: 'DOU',
      checks: [
        {
          id: randomUUID(),
          externalId: '1',
          title: 'Developer',
          url: 'https://jobs.dou.ua/companies/test/vacancies/1/',
          lastSeenAt: new Date().toISOString(),
          statusCheckedAt: null,
          result: 'CLOSED',
        },
      ],
    }),
    { applied: 0 },
  );
  assert.equal(sources.length, fixtures.size);
  assert.deepEqual(
    new Set(sources.map(({ name }) => name)),
    new Set(fixtures.keys()),
  );
  for (const source of sources) {
    const row = await getSource(source.name);
    assert.deepEqual(source, {
      name: row.name,
      baseUrl: row.baseUrl,
      isEnabled: row.isEnabled,
      lastAttemptAt: row.lastAttemptAt?.toISOString() ?? null,
      lastSuccessAt: row.lastSuccessAt?.toISOString() ?? null,
    });
  }
}

/** Record the caller-owned credentials independently from the server's response. */
async function acquire(client, source) {
  const input = createAcquisition(source, 'LOCAL');
  const run = await client.acquire(input);
  assert.equal(run.replayed, false);
  assert.equal(run.requestId, input.requestId);
  assert.equal(run.source, source);
  assert.equal(run.heartbeatIntervalSeconds, 60);
  return { input, run };
}

/** Exercise active lease replay, owner checks and renewal before the first commit. */
async function checkLease(client, { input, run }) {
  const owner = { leaseToken: input.leaseToken };
  const stranger = { leaseToken: randomBytes(32).toString('hex') };
  assert.deepEqual(await client.acquire(input), { ...run, replayed: true });
  await expectHttp(
    client.acquire({ ...input, ...stranger }),
    409,
    'ACQUIRE_REQUEST_CONFLICT',
  );
  await expectHttp(
    client.acquire(createAcquisition(input.source)),
    409,
    'SOURCE_ALREADY_RUNNING',
  );
  await expectHttp(
    client.heartbeat(randomUUID(), owner),
    404,
    'SCRAPE_RUN_NOT_FOUND',
  );
  await expectHttp(
    client.heartbeat(run.runId, stranger),
    403,
    'LEASE_TOKEN_INVALID',
  );

  const heartbeat = await client.heartbeat(run.runId, owner);
  const stored = await getRun(run.runId);
  assert.equal(stored.status, 'RUNNING');
  assert.deepEqual(heartbeat, {
    runId: run.runId,
    leaseExpiresAt: stored.leaseExpiresAt.toISOString(),
    heartbeatIntervalSeconds: run.heartbeatIntervalSeconds,
  });
  assert.ok(heartbeat.leaseExpiresAt >= run.leaseExpiresAt);
}

/** Replay the same result and reject conflicting submissions without rewriting state. */
async function checkReplay(client, execution, payload, receipt) {
  const { input, run } = execution;
  const before = await getRun(run.runId);
  const source = await getSource(run.source);
  const jobs = await snapshotJobs();
  assert.deepEqual(await client.complete(run.runId, payload), {
    ...receipt,
    replayed: true,
  });
  const conflict = createPayload(execution, payload.result.jobs, {
    durationMs: 999,
  });
  await expectHttp(
    client.complete(run.runId, conflict),
    409,
    'COMPLETION_CONFLICT',
  );
  await expectHttp(client.acquire(input), 409, 'ACQUIRE_REQUEST_INACTIVE');
  await expectHttp(
    client.heartbeat(run.runId, { leaseToken: input.leaseToken }),
    409,
    'LEASE_INACTIVE',
  );
  assert.deepEqual(await getRun(run.runId), before);
  assert.deepEqual(await getSource(run.source), source);
  assert.deepEqual(await snapshotJobs(), jobs);
}

/** Partial and failed runs must leave the previous successful collection time intact. */
async function checkIncompleteRuns(client) {
  const source = 'DOU';
  const { lastSuccessAt } = await getSource(source);
  const partial = await acquire(client, source);
  const partialBody = createPayload(partial, fixtures.get(source).slice(0, 1), {
    status: 'PARTIAL',
    counts: { fetched: 2, normalized: 1, rejected: 1, duplicates: 0 },
    issues: [
      {
        stage: 'NORMALIZE',
        code: 'NORMALIZATION_FAILED',
        message: 'Invalid vacancy',
        rawIndex: 1,
      },
    ],
  });
  const partialReceipt = await client.complete(partial.run.runId, partialBody);
  await assertReceipt(partialReceipt, partial, partialBody, 0, 0, 1);
  assert.deepEqual((await getSource(source)).lastSuccessAt, lastSuccessAt);

  const failed = await acquire(client, source);
  const failedBody = createPayload(failed, [], {
    status: 'FAILED',
    counts: { fetched: null, normalized: 0, rejected: 0, duplicates: 0 },
    issues: [
      {
        stage: 'FETCH',
        code: 'HTTP_RATE_LIMITED',
        message: 'Rate limited',
        httpStatus: 429,
      },
    ],
  });
  const failedReceipt = await client.complete(failed.run.runId, failedBody);
  await assertReceipt(failedReceipt, failed, failedBody, 0, 0, 0);
  assert.deepEqual((await getSource(source)).lastSuccessAt, lastSuccessAt);
}

await withIngestionFixture(async ({ baseUrl }) => {
  const wrongKey = randomBytes(32).toString('hex');
  await withClient(baseUrl, wrongKey, (client) =>
    expectHttp(client.getSources(), 401),
  );

  await withClient(baseUrl, API_KEY, async (client, context) => {
    useOfflineProviders(context);
    const scraper = context.get(ScraperService);
    await checkRegistry(client);
    assert.equal(
      (await scraper.executeSource('JOBICO')).skipReason,
      'DISABLED',
    );
    await expectHttp(
      client.acquire(createAcquisition('JOBICO')),
      409,
      'SOURCE_DISABLED',
    );
    await enableJobico();
    console.log('[PASS] Authentication, source registry and disabled source');

    await checkLostReplies(context, () =>
      checkPipeline(scraper, client, 'MANUAL', true),
    );
    for (const [source, jobs] of fixtures) {
      const execution = await acquire(client, source);
      await checkLease(client, execution);
      const payload = createPayload(execution, jobs);
      const receipt = await client.complete(execution.run.runId, payload);
      await assertReceipt(receipt, execution, payload, 0, 0, jobs.length);
      await checkReplay(client, execution, payload, receipt);
      console.log(
        '[PASS]',
        source,
        jobs.length,
        'jobs, heartbeat, replay and conflicts',
      );
    }
    await assertBaselineRelations();
    await checkRegistry(client);
    console.log('[PASS] 575 jobs, 142 skills and 1152 job-to-skill relations');

    await checkPipeline(scraper, client, 'LOCAL', false);
    await checkIncompleteRuns(client);
    await assertBaselineRelations();
    await checkRegistry(client);
    console.log('[PASS] 575 unchanged jobs, PARTIAL and FAILED results');
  });
});

console.log('[PASS] Database cleanup and source metadata restoration');
