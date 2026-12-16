// Check the final diagnostic output against the saved vacancy baseline.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';

import {
  normalizedJobSchema,
} from '../dist/common/schemas/normalized-job.schema.js';

const replay = process.argv[2];

if (!replay) {
  throw new Error('Missing replay directory');
}

const baseline = 'diagnostics/jobico-final-baseline';

const sources = [
  ['jobico', 494],
  ['djinni', 60],
  ['dou', 21],
];

const results = [];

/** Read a saved JSON fixture from the requested diagnostic directory. */
function read(directory, filename) {
  return JSON.parse(
    fs.readFileSync(
      path.join(directory, filename),
      'utf8',
    ),
  );
}

/** Count occurrences of each normalized field value for comparison. */
function distribution(jobs, field) {
  const counts = {};

  for (const job of jobs) {
    const value = job[field] ?? 'MISSING';
    counts[value] = (counts[value] ?? 0) + 1;
  }

  return counts;
}

console.log('Final baseline:', baseline);
console.log('Final replay:', replay);

// 1. Deterministic replay validation.

for (const [source, expectedCount] of sources) {
  const raw = read(
    baseline,
    `${source}-raw.json`,
  );

  const previous = read(
    baseline,
    `${source}-normalized.json`,
  );

  const current = read(
    replay,
    `${source}-normalized.json`,
  );

  const summary = read(
    replay,
    `${source}-summary.json`,
  );

  assert.equal(raw.length, expectedCount);
  assert.equal(previous.length, expectedCount);
  assert.equal(current.length, expectedCount);

  assert.equal(
    new Set(current.map(job => job.externalId)).size,
    expectedCount,
  );

  assert.equal(summary.counts.failed, 0);
  assert.equal(summary.counts.changed, 0);
  assert.equal(summary.counts.added, 0);
  assert.equal(summary.counts.missing, 0);

  assert.deepStrictEqual(
    summary.fieldChanges,
    {},
  );

  assert.deepStrictEqual(
    current,
    previous,
    `${source}: deterministic replay failed`,
  );

  for (const job of current) {
    const validation =
      normalizedJobSchema.safeParse(job);

    assert.equal(
      validation.success,
      true,
      `${source}: invalid job ${job.externalId}`,
    );

    assert.equal(
      job.source,
      source.toUpperCase(),
    );
  }

  results.push({
    source,
    raw: raw.length,
    normalized: current.length,
    identical: current.length,
    failed: 0,
    duplicateIds: 0,
  });
}

console.log('\n=== FINAL REPLAY VALIDATION ===');
console.table(results);

// 2. Complete Jobico quality audit comparison.

const original = read(
  'diagnostics/jobico-baseline',
  'jobico-normalized.json',
);

const final = read(
  replay,
  'jobico-normalized.json',
);

assert.equal(original.length, 494);
assert.equal(final.length, 494);

const originalById = new Map(
  original.map(job => [job.externalId, job]),
);

assert.equal(originalById.size, 494);

const changes = [];
const changedIds = new Set();
const fieldChanges = {};

for (const job of final) {
  const previous = originalById.get(
    job.externalId,
  );

  assert.ok(
    previous,
    `Unexpected vacancy: ${job.externalId}`,
  );

  const fields = new Set([
    ...Object.keys(previous),
    ...Object.keys(job),
  ]);

  for (const field of fields) {
    if (
      isDeepStrictEqual(
        previous[field],
        job[field],
      )
    ) {
      continue;
    }

    changedIds.add(job.externalId);

    fieldChanges[field] =
      (fieldChanges[field] ?? 0) + 1;

    changes.push({
      externalId: job.externalId,
      company: job.company,
      field,
      before: previous[field],
      after: job[field],
    });
  }
}

assert.deepStrictEqual(fieldChanges, {
  category: 6,
  workFormat: 16,
  employmentType: 5,
});

assert.equal(changes.length, 27);

console.log('\n=== CUMULATIVE FIELD CHANGES ===');
console.table(fieldChanges);

console.log('\n=== ALL QUALITY IMPROVEMENTS ===');
console.table(changes);

// 3. Final distributions.

assert.deepStrictEqual(
  distribution(final, 'category'),
  {
    OTHER: 471,
    FULLSTACK: 13,
    FRONTEND: 1,
    BACKEND: 9,
  },
);

assert.deepStrictEqual(
  distribution(final, 'workFormat'),
  {
    REMOTE: 326,
    HYBRID: 48,
    OFFICE: 107,
    UNKNOWN: 13,
  },
);

assert.deepStrictEqual(
  distribution(final, 'employmentType'),
  {
    FULL_TIME: 471,
    PART_TIME: 13,
    CONTRACT: 10,
  },
);

for (const field of [
  'category',
  'workFormat',
  'employmentType',
]) {
  console.log(`\n=== ${field.toUpperCase()} ===`);

  console.table({
    original: distribution(original, field),
    final: distribution(final, field),
  });
}

// 4. Legacy adapter compatibility.

for (const source of ['djinni', 'dou']) {
  const previous = read(
    'diagnostics/work-format-a-baseline',
    `${source}-normalized.json`,
  );

  const current = read(
    replay,
    `${source}-normalized.json`,
  );

  assert.deepStrictEqual(
    current,
    previous,
    `${source}: unexpected legacy regression`,
  );
}

// 5. Source field preservation.

const rawJobico = read(
  baseline,
  'jobico-raw.json',
);

const rawById = new Map(
  rawJobico.map(job => [
    job.externalId,
    job,
  ]),
);

assert.equal(rawById.size, 494);

for (const job of final) {
  const raw = rawById.get(job.externalId);

  assert.ok(raw);

  for (const field of [
    'externalId',
    'title',
    'company',
    'description',
    'url',
    'publishedAt',
  ]) {
    assert.deepStrictEqual(
      job[field],
      raw[field],
      `Source field mismatch: ${job.externalId}:${field}`,
    );
  }
}

console.log('\n=== FINAL ACCEPTANCE SUMMARY ===');

console.table({
  regressionVacancies: 575,
  identicalReplayVacancies: 575,
  jobicoVacancies: final.length,
  correctedVacancies: changedIds.size,
  correctedFields: changes.length,
  categoryFixes: fieldChanges.category,
  workFormatFixes: fieldChanges.workFormat,
  employmentFixes: fieldChanges.employmentType,
  legacyRegressions: 0,
  normalizationFailures: 0,
  duplicateIds: 0,
  lostVacancies: 0,
});

console.log('\nFINAL JOBICO ACCEPTANCE: PASSED');
