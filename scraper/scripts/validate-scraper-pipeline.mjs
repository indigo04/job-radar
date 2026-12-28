// Exercise the compiled pipeline with offline fixtures and simulated source failures.
import 'reflect-metadata';

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { AxiosError } from 'axios';
import { NestFactory } from '@nestjs/core';
import { BackendApiTransportService } from '../dist/backend-api/backend-api-transport.service.js';

// Explicit offline test configuration.
// Set it before importing AppModule.

process.env.SCRAPER_ENABLED_SOURCES = 'DJINNI,DOU,JOBICO';

process.env.SCRAPER_SCHEDULER_ENABLED = 'false';

process.env.SCRAPE_INTERVAL_MINUTES = '15';
process.env.INTERNAL_API_KEY = '';

const { AppModule } = await import('../dist/app.module.js');

const { ScraperService } = await import('../dist/scraper/scraper.service.js');

const { ScraperConfigService } =
  await import('../dist/scraper/scraper-config.service.js');

const { AdapterRegistryService } =
  await import('../dist/adapters/adapter-registry.service.js');

const { JobSource } = await import('../dist/common/enums/job.enums.js');

const { normalizedJobSchema } =
  await import('../dist/common/schemas/normalized-job.schema.js');

const { assertSourceExecutionResult } =
  await import('../dist/scraper/scrape-execution-invariants.js');

const BASELINE = 'diagnostics/jobico-final-baseline';

const D = JobSource.DJINNI;
const O = JobSource.DOU;
const J = JobSource.JOBICO;

const SOURCES = [D, O, J];

const EXPECTED_COUNTS = {
  [D]: 60,
  [O]: 21,
  [J]: 494,
};

const fixtures = new Map();

const fetchCalls = new Map();

const checks = [];

/** Load a diagnostic fixture and verify that its top level is an array. */
function readArray(filename) {
  const file = path.join(BASELINE, filename);

  const data = JSON.parse(fs.readFileSync(file, 'utf8'));

  assert.ok(Array.isArray(data), `Expected array in ${file}`);

  return data;
}

/** Verify the counts and identities of each source before testing the pipeline. */
function loadFixtures() {
  for (const source of SOURCES) {
    const name = source.toLowerCase();

    const raw = readArray(`${name}-raw.json`);

    const normalized = readArray(`${name}-normalized.json`);

    assert.equal(
      raw.length,
      EXPECTED_COUNTS[source],
      `${source}: unexpected raw count`,
    );

    assert.equal(
      normalized.length,
      EXPECTED_COUNTS[source],
      `${source}: unexpected normalized count`,
    );

    assert.equal(
      new Set(normalized.map((job) => job.externalId)).size,
      normalized.length,
      `${source}: duplicate baseline IDs`,
    );

    for (const job of normalized) {
      assert.equal(job.source, source);

      assert.ok(
        normalizedJobSchema.safeParse(job).success,
        `${source}: invalid baseline job ${job.externalId}`,
      );
    }

    fixtures.set(source, {
      raw,
      normalized,
    });
  }
}

/** Retrieve the expected raw and normalized records for a provider. */
function getFixture(source) {
  const fixture = fixtures.get(source);

  assert.ok(fixture, `Missing fixture for ${source}`);

  return fixture;
}

/** Record a completed scenario after its assertions succeed. */
function markPassed(name) {
  checks.push({
    check: name,
    status: 'PASSED',
  });

  console.log(`[PASS] ${name}`);
}

/** Resolve the registered provider from the isolated application context. */
function getAdapter(registry, source) {
  return registry.withAdapter(source, (adapter) => adapter);
}

/** Substitute deterministic offline data for the external request. */
function mockFetch(registry, source, factory) {
  registry.withAdapter(source, (adapter) => {
    adapter.fetchJobs = async () => {
      fetchCalls.set(source, (fetchCalls.get(source) ?? 0) + 1);

      return factory();
    };
  });
}

/** Restore baseline collection behavior for one provider. */
function restoreFixtureFetch(registry, source) {
  mockFetch(registry, source, () => structuredClone(getFixture(source).raw));
}

/** Reset provider responses between independent pipeline scenarios. */
function resetFixtureFetches(registry) {
  fetchCalls.clear();

  for (const source of SOURCES) {
    restoreFixtureFetch(registry, source);
  }
}

/** Keep the real client and its schemas, simulating only the internal HTTP exchange. */
function useOfflineBackend(transport) {
  let active;
  transport.request = async (request, schema) => {
    const { operation, body } = request;
    if (operation === 'sources') {
      assert.equal(active, undefined);
      return schema.parse({
        sources: SOURCES.map((name) => ({
          name,
          baseUrl: 'https://example.org',
          isEnabled: true,
          lastAttemptAt: null,
          lastSuccessAt: null,
        })),
      });
    }
    if (operation === 'acquire') {
      assert.equal(active, undefined);
      active = {
        ...body,
        runId: randomUUID(),
        startedAt: new Date().toISOString(),
      };
      return schema.parse({
        runId: active.runId,
        source: body.source,
        requestId: body.requestId,
        startedAt: active.startedAt,
        leaseExpiresAt: new Date(Date.now() + 300_000).toISOString(),
        heartbeatIntervalSeconds: 60,
        replayed: false,
      });
    }
    assert.equal(operation, 'complete');
    assert.equal(request.runId, active.runId);
    assert.ok(body.leaseToken === active.leaseToken);
    const { source, status, durationMs, counts } = body.result;
    assert.equal(source, active.source);
    const jobsFound = counts.normalized;
    const receipt = schema.parse({
      runId: active.runId,
      requestId: active.requestId,
      source,
      status,
      durationMs,
      counts,
      replayed: false,
      startedAt: active.startedAt,
      finishedAt: new Date().toISOString(),
      persistence: {
        jobsFound,
        jobsCreated: jobsFound,
        jobsUpdated: 0,
        jobsSkipped: 0,
      },
    });
    active = undefined;
    return receipt;
  };
}

/** Produce a comparable representation independent of input order. */
function canonicalJobs(jobs) {
  return JSON.parse(JSON.stringify(jobs)).sort((a, b) =>
    a.externalId.localeCompare(b.externalId),
  );
}

/** Compare normalized records with the saved source snapshot. */
function assertJobsMatchBaseline(result) {
  const expected = getFixture(result.source).normalized;

  assert.equal(
    result.jobs.length,
    expected.length,
    `${result.source}: job count mismatch`,
  );

  assert.deepStrictEqual(
    canonicalJobs(result.jobs),
    canonicalJobs(expected),
    `${result.source}: normalized jobs differ from baseline`,
  );
}

/** Verify one successful execution against the provider baseline. */
function assertSuccessfulSource(result) {
  const expected = EXPECTED_COUNTS[result.source];

  assertSourceExecutionResult(result, result.source);

  assert.equal(result.status, 'SUCCESS', `${result.source}: expected SUCCESS`);

  assert.deepStrictEqual(result.counts, {
    fetched: expected,
    normalized: expected,
    rejected: 0,
    duplicates: 0,
  });

  assert.deepStrictEqual(result.issues, []);

  assertJobsMatchBaseline(result);
}

/** Check aggregate totals and every provider result against the reference data. */
function assertFullSuccessfulRun(result) {
  assert.equal(result.status, 'SUCCESS');

  assert.deepStrictEqual(result.sources, SOURCES);

  assert.deepStrictEqual(
    result.sourceResults.map((item) => item.source),
    SOURCES,
  );

  assert.deepStrictEqual(result.counts, {
    sources: {
      requested: 3,
      success: 3,
      partial: 0,
      failed: 0,
      skipped: 0,
    },

    jobs: {
      knownFetched: 575,
      sourcesWithoutFetchCount: 0,
      normalized: 575,
      rejected: 0,
      duplicates: 0,
    },
  });

  for (const item of result.sourceResults) {
    assertSuccessfulSource(item);
  }
}

loadFixtures();

console.log(`Baseline: ${BASELINE}`);

console.table(
  SOURCES.map((source) => ({
    source,

    raw: getFixture(source).raw.length,

    normalized: getFixture(source).normalized.length,
  })),
);

const app = await NestFactory.createApplicationContext(AppModule, {
  logger: false,
  abortOnError: false,
});

try {
  useOfflineBackend(app.get(BackendApiTransportService));
  const scraper = app.get(ScraperService);

  const registry = app.get(AdapterRegistryService);

  const config = app.get(ScraperConfigService);

  assert.deepStrictEqual(config.getConfig().enabledSources, SOURCES);

  assert.equal(config.getConfig().schedulerEnabled, false);

  assert.deepStrictEqual(registry.getSources(), [...SOURCES, JobSource.ROBOTA_UA, JobSource.ASHBY_WEB3, JobSource.LEVER_WEB3, JobSource.CAREERS, JobSource.WEB3_CAREER, JobSource.FIND_WEB3]);

  // Ensure that every enabled fixture adapter
  // receives an offline fetch implementation.

  for (const source of SOURCES) {
    const adapter = getAdapter(registry, source);

    assert.equal(typeof adapter.fetchJobs, 'function');

    assert.equal(typeof adapter.normalizeJob, 'function');

    restoreFixtureFetch(registry, source);
  }

  // =================================================
  // 1. Full successful execution.
  // =================================================

  resetFixtureFetches(registry);

  const first = await scraper.execute({
    sources: SOURCES,
    trigger: 'MANUAL',
  });

  assertFullSuccessfulRun(first);

  for (const source of SOURCES) {
    assert.equal(fetchCalls.get(source), 1);
  }

  markPassed('Full execution: 575/575 baseline vacancies');

  // =================================================
  // 2. Deterministic repeat.
  // =================================================

  const second = await scraper.execute({
    sources: [D, O, J, D, O],
    trigger: 'MANUAL',
  });

  assertFullSuccessfulRun(second);

  for (let index = 0; index < SOURCES.length; index++) {
    assert.deepStrictEqual(
      canonicalJobs(second.sourceResults[index].jobs),
      canonicalJobs(first.sourceResults[index].jobs),
    );
  }

  for (const source of SOURCES) {
    assert.equal(fetchCalls.get(source), 2);
  }

  markPassed('Deterministic replay and source deduplication');

  // =================================================
  // 3. Real fixtures with duplicate and invalid raw job.
  // =================================================

  resetFixtureFetches(registry);

  mockFetch(registry, D, () => {
    const raw = structuredClone(getFixture(D).raw);

    return [
      ...raw,

      // Duplicate existing raw vacancy.
      structuredClone(raw[0]),

      // Invalid raw vacancy.
      null,
    ];
  });

  const partial = await scraper.execute({
    sources: [D, O],
    trigger: 'MANUAL',
  });

  assert.equal(partial.status, 'PARTIAL');

  assert.deepStrictEqual(partial.counts.sources, {
    requested: 2,
    success: 1,
    partial: 1,
    failed: 0,
    skipped: 0,
  });

  assert.deepStrictEqual(partial.counts.jobs, {
    knownFetched: 83,
    sourcesWithoutFetchCount: 0,
    normalized: 81,
    rejected: 1,
    duplicates: 1,
  });

  const partialDjinni = partial.sourceResults[0];

  assertSourceExecutionResult(partialDjinni, D);

  assert.equal(partialDjinni.status, 'PARTIAL');

  assert.deepStrictEqual(partialDjinni.counts, {
    fetched: 62,
    normalized: 60,
    rejected: 1,
    duplicates: 1,
  });

  assert.equal(partialDjinni.issues.length, 1);

  assert.equal(partialDjinni.issues[0].stage, 'NORMALIZE');

  assert.equal(partialDjinni.issues[0].code, 'NORMALIZATION_FAILED');

  assert.equal(partialDjinni.issues[0].rawIndex, 61);

  assertJobsMatchBaseline(partialDjinni);

  assertSuccessfulSource(partial.sourceResults[1]);

  assert.equal(fetchCalls.get(D), 1);
  assert.equal(fetchCalls.get(O), 1);

  markPassed(
    'Invalid raw job and duplicate isolation: 81 valid vacancies preserved',
  );

  // =================================================
  // 4. HTTP failure and unavailable sources.
  // =================================================

  resetFixtureFetches(registry);

  mockFetch(registry, O, () => {
    throw Object.assign(new AxiosError('Request failed with status code 429'), {
      response: {
        status: 429,
      },
    });
  });

  const failed = await scraper.execute({
    sources: [D, O, J, JobSource.WORK_UA, JobSource.ROBOTA_UA],

    trigger: 'MANUAL',
  });

  assert.equal(failed.status, 'PARTIAL');

  assert.deepStrictEqual(failed.counts.sources, {
    requested: 5,
    success: 2,
    partial: 0,
    failed: 1,
    skipped: 2,
  });

  assert.deepStrictEqual(failed.counts.jobs, {
    knownFetched: 554,
    sourcesWithoutFetchCount: 3,
    normalized: 554,
    rejected: 0,
    duplicates: 0,
  });

  assertSuccessfulSource(failed.sourceResults[0]);

  const failedDou = failed.sourceResults[1];

  assertSourceExecutionResult(failedDou, O);

  assert.equal(failedDou.status, 'FAILED');

  assert.deepStrictEqual(failedDou.issues, [
    {
      stage: 'FETCH',
      code: 'HTTP_RATE_LIMITED',
      httpStatus: 429,
      message: 'HTTP rate limit exceeded',
    },
  ]);

  assertSuccessfulSource(failed.sourceResults[2]);

  for (const item of failed.sourceResults.slice(3)) {
    assertSourceExecutionResult(item, item.source);

    assert.equal(item.status, 'SKIPPED');

    assert.equal(item.skipReason, item.source === JobSource.ROBOTA_UA ? 'DISABLED' : 'NOT_REGISTERED');
  }

  for (const source of SOURCES) {
    assert.equal(fetchCalls.get(source), 1);
  }

  markPassed(
    'HTTP 429 isolation and unavailable sources: 554 valid vacancies preserved',
  );

  // =================================================
  // 5. Recovery after failure.
  // =================================================

  resetFixtureFetches(registry);

  const recovered = await scraper.executeSource(O);

  assertSuccessfulSource(recovered);

  assert.equal(fetchCalls.get(O), 1);

  assert.equal(fetchCalls.get(D) ?? 0, 0);

  assert.equal(fetchCalls.get(J) ?? 0, 0);

  markPassed('Recovery after failure and execution lock release');

  console.log('\n=== PIPELINE VALIDATION SUMMARY ===');

  console.table(checks);

  assert.equal(checks.length, 5);

  console.log('\nFULL SCRAPER PIPELINE VALIDATION: PASSED');
} finally {
  await app.close();
}
