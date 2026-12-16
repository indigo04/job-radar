// Verify deterministic completion digests and sensitivity to payload changes.
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  hashCompletionResult,
  serializeCompletionResult,
} from '../dist/internal-api/ingestion/completion-hash.js';

import { sourceExecutionSchema } from '../dist/internal-api/schemas/source-execution.schema.js';

const BASELINE = '../scraper/diagnostics/jobico-final-baseline';

const EXPECTED_COUNTS = {
  DJINNI: 60,
  DOU: 21,
  JOBICO: 494,
};

const EXPECTED_SKILLS = 142;
const EXPECTED_RELATIONS = 1152;

const uniqueSkills = new Set();
const hashes = new Set();

let totalJobs = 0;
let totalRelations = 0;

const results = [];

/** Rebuild nested objects with reversed key order to verify canonical hashing. */
function reverseKeys(value) {
  if (Array.isArray(value)) {
    return value.map(reverseKeys);
  }

  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .reverse()
        .map(([key, item]) => [key, reverseKeys(item)]),
    );
  }

  return value;
}

for (const [source, expectedCount] of Object.entries(EXPECTED_COUNTS)) {
  const jobs = JSON.parse(
    fs.readFileSync(
      `${BASELINE}/${source.toLowerCase()}-normalized.json`,
      'utf8',
    ),
  );

  assert.equal(jobs.length, expectedCount);

  const result = sourceExecutionSchema.parse({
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
  });

  const hash = hashCompletionResult(result);

  assert.match(hash, /^[a-f0-9]{64}$/u);

  const reordered = reverseKeys(result);

  assert.equal(
    hashCompletionResult(reordered),
    hash,
    `${source}: property order changed hash`,
  );

  assert.deepStrictEqual(
    JSON.parse(serializeCompletionResult(result)),
    result,
    `${source}: serialized payload mismatch`,
  );

  const roundTrip = sourceExecutionSchema.parse(
    JSON.parse(JSON.stringify(result)),
  );

  assert.equal(
    hashCompletionResult(roundTrip),
    hash,
    `${source}: JSON round trip changed hash`,
  );

  const modified = {
    ...result,

    jobs: result.jobs.map((job, index) =>
      index === 0
        ? {
            ...job,

            title: `${job.title} [changed]`,
          }
        : job,
    ),
  };

  assert.notEqual(
    hashCompletionResult(modified),
    hash,
    `${source}: job mutation was not detected`,
  );

  assert.ok(!hashes.has(hash));

  hashes.add(hash);

  totalJobs += jobs.length;

  for (const job of jobs) {
    for (const skill of job.skills) {
      uniqueSkills.add(skill);
      totalRelations++;
    }
  }

  results.push({
    source,
    jobs: jobs.length,
    hash: hash.slice(0, 16) + '...',
    status: 'PASSED',
  });
}

assert.equal(totalJobs, 575);

assert.equal(uniqueSkills.size, EXPECTED_SKILLS);

assert.equal(totalRelations, EXPECTED_RELATIONS);

assert.equal(hashes.size, 3);

console.log(`Baseline: ${BASELINE}`);

console.table(results);

console.table({
  jobs: totalJobs,
  uniqueSkills: uniqueSkills.size,
  relations: totalRelations,
  distinctHashes: hashes.size,
});

console.log('\nCOMPLETION HASH VALIDATION: PASSED');
