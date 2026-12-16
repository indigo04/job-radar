// Check ingestion payloads against the compiled backend schemas without database access.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { INGESTION_LIMITS } from '../dist/internal-api/schemas/ingestion.limits.js';

import { completeScrapeRunSchema } from '../dist/internal-api/schemas/scrape-run.schema.js';

const BASELINE = '../scraper/diagnostics/jobico-final-baseline';

const expectedCounts = {
  djinni: 60,
  dou: 21,
  jobico: 494,
};

const results = [];

const failures = [];

let totalVacancies = 0;

for (const [name, expectedCount] of Object.entries(expectedCounts)) {
  const source = name.toUpperCase();

  const jobs = JSON.parse(
    fs.readFileSync(path.join(BASELINE, `${name}-normalized.json`), 'utf8'),
  );

  assert.ok(Array.isArray(jobs));

  assert.equal(
    jobs.length,
    expectedCount,
    `${source}: baseline count mismatch`,
  );

  const payload = {
    // Test-only credential.
    leaseToken: 'a'.repeat(64),

    result: {
      source,
      status: 'SUCCESS',

      startedAt: '2026-12-08T10:00:00.000Z',
      finishedAt: '2026-12-08T10:00:01.000Z',
      durationMs: 1000,

      counts: {
        fetched: jobs.length,
        normalized: jobs.length,
        rejected: 0,
        duplicates: 0,
      },

      jobs,
      issues: [],
    },
  };

  const bytes = Buffer.byteLength(JSON.stringify(payload), 'utf8');

  assert.ok(
    bytes <= INGESTION_LIMITS.bodyBytes,
    `${source}: payload exceeds body limit`,
  );

  const validation = completeScrapeRunSchema.safeParse(payload);

  if (!validation.success) {
    for (const issue of validation.error.issues) {
      failures.push({
        source,
        path: issue.path.join('.'),
        code: issue.code,
        message: issue.message,
      });
    }

    results.push({
      source,
      jobs: jobs.length,
      payloadBytes: bytes,
      payloadKiB: Number((bytes / 1024).toFixed(2)),
      status: 'FAILED',
    });

    continue;
  }

  assert.deepStrictEqual(
    validation.data,
    payload,
    `${source}: validation modified the payload`,
  );

  totalVacancies += jobs.length;

  results.push({
    source,

    jobs: jobs.length,

    payloadBytes: bytes,

    payloadKiB: Number((bytes / 1024).toFixed(2)),

    limitUsage: Number(((bytes / INGESTION_LIMITS.bodyBytes) * 100).toFixed(2)),

    status: 'PASSED',
  });
}

console.log(`Baseline: ${BASELINE}`);

console.log('\n=== INGESTION CONTRACT VALIDATION ===');

console.table(results);

if (failures.length > 0) {
  console.log('\n=== VALIDATION FAILURES ===');

  console.table(failures.slice(0, 100));

  console.log(`Total validation issues: ${failures.length}`);
}

assert.equal(
  failures.length,
  0,
  'Baseline contains incompatible ingestion data',
);

assert.equal(totalVacancies, 575);

assert.equal(results.length, 3);

console.log('\n=== FINAL SUMMARY ===');

console.table({
  sources: results.length,
  validatedVacancies: totalVacancies,
  validationFailures: failures.length,
  modifiedPayloads: 0,
});

console.log('\nINGESTION CONTRACT VALIDATION: PASSED');
