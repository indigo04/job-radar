// Compare employment classifications across saved diagnostic runs.
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

const [baseline, replay] = process.argv.slice(2);

if (!baseline || !replay) {
  throw new Error('Missing regression directories');
}

const expected = new Map([
  [
    '6abcc21bf1829870b168e8d0',
    ['INTERNSHIP', 'FULL_TIME'],
  ],
  [
    '6ae9e855598f94dc9a3d1175',
    ['INTERNSHIP', 'FULL_TIME'],
  ],
  [
    '6ab65da0e4a30ced0e7a9f87',
    ['INTERNSHIP', 'FULL_TIME'],
  ],
  [
    '6a995087087a5be6c2c96ac6',
    ['INTERNSHIP', 'FULL_TIME'],
  ],
  [
    '6abd13e81fd345b15ed92528',
    ['UNKNOWN', 'CONTRACT'],
  ],
]);

const sources = [
  ['jobico', 494],
  ['djinni', 60],
  ['dou', 21],
];

const changes = [];
const unexpectedChanges = [];
const nonEmploymentChanges = [];
const identityMismatches = [];
const countMismatches = [];
const diagnosticFailures = [];
const summaries = [];

const passedTargets = new Set();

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
function distribution(jobs) {
  const counts = {
    FULL_TIME: 0,
    PART_TIME: 0,
    CONTRACT: 0,
    INTERNSHIP: 0,
    UNKNOWN: 0,
  };

  for (const job of jobs) {
    counts[job.employmentType]++;
  }

  return counts;
}

console.log('Baseline:', baseline);
console.log('Replay:', replay);

for (const [source, count] of sources) {
  const filename = `${source}-normalized.json`;

  const before = read(baseline, filename);
  const after = read(replay, filename);

  const summary = read(
    replay,
    `${source}-summary.json`,
  );

  if (
    summary.counts.failed !== 0 ||
    summary.counts.added !== 0 ||
    summary.counts.missing !== 0
  ) {
    diagnosticFailures.push({
      source,
      ...summary.counts,
    });
  }

  const beforeById = new Map(
    before.map(job => [job.externalId, job]),
  );

  const afterById = new Map(
    after.map(job => [job.externalId, job]),
  );

  if (
    before.length !== count ||
    after.length !== count ||
    beforeById.size !== before.length ||
    afterById.size !== after.length
  ) {
    countMismatches.push(source);
  }

  let changed = 0;

  for (const previous of before) {
    const current = afterById.get(
      previous.externalId,
    );

    if (!current) {
      identityMismatches.push({
        source,
        externalId: previous.externalId,
        reason: 'Missing vacancy',
      });

      continue;
    }

    if (!isDeepStrictEqual(previous, current)) {
      changed++;
    }

    const {
      employmentType: beforeType,
      ...beforeFields
    } = previous;

    const {
      employmentType: afterType,
      ...afterFields
    } = current;

    if (
      !isDeepStrictEqual(
        beforeFields,
        afterFields,
      )
    ) {
      const fields = [
        ...new Set([
          ...Object.keys(beforeFields),
          ...Object.keys(afterFields),
        ]),
      ].filter(field =>
        !isDeepStrictEqual(
          beforeFields[field],
          afterFields[field],
        ),
      );

      nonEmploymentChanges.push({
        source,
        externalId: current.externalId,
        fields: fields.join(', '),
      });
    }

    if (beforeType === afterType) {
      continue;
    }

    const expectedChange =
      source === 'jobico'
        ? expected.get(current.externalId)
        : undefined;

    const row = {
      source,
      externalId: current.externalId,
      company: current.company,
      title: current.title,
      before: beforeType,
      after: afterType,
      expected: expectedChange?.[1],
    };

    changes.push(row);

    if (
      expectedChange !== undefined &&
      beforeType === expectedChange[0] &&
      afterType === expectedChange[1]
    ) {
      passedTargets.add(current.externalId);
    } else {
      unexpectedChanges.push(row);
    }
  }

  for (const current of after) {
    if (!beforeById.has(current.externalId)) {
      identityMismatches.push({
        source,
        externalId: current.externalId,
        reason: 'Added vacancy',
      });
    }
  }

  summaries.push({
    source,
    before: before.length,
    after: after.length,
    changed,
    unchanged: after.length - changed,
  });

  console.log(
    `\n=== ${source.toUpperCase()} EMPLOYMENT DISTRIBUTION ===`,
  );

  console.table({
    before: distribution(before),
    after: distribution(after),
  });
}

console.log('\n=== REGRESSION SUMMARY ===');
console.table(summaries);

console.log('\n=== EMPLOYMENT CHANGES ===');
console.table(changes);

console.log('\n=== UNEXPECTED CHANGES ===');
console.table(unexpectedChanges);

console.log('\n=== NON-EMPLOYMENT CHANGES ===');
console.table(nonEmploymentChanges);

console.log('\n=== IDENTITY MISMATCHES ===');
console.table(identityMismatches);

console.log('\n=== COUNT MISMATCHES ===');
console.table(countMismatches);

console.log('\n=== DIAGNOSTIC FAILURES ===');
console.table(diagnosticFailures);

console.log('\n=== MISSING TARGET FIXES ===');

console.table(
  [...expected.entries()]
    .filter(([id]) => !passedTargets.has(id))
    .map(([externalId, [before, after]]) => ({
      externalId,
      before,
      expected: after,
    })),
);

const checks = {
  all575JobsPreserved:
    countMismatches.length === 0 &&
    identityMismatches.length === 0,

  allExpectedFixesApplied:
    passedTargets.size === expected.size,

  expectedChangeCount:
    changes.length === expected.size,

  noUnexpectedChanges:
    unexpectedChanges.length === 0,

  noNonEmploymentChanges:
    nonEmploymentChanges.length === 0,

  noDiagnosticFailures:
    diagnosticFailures.length === 0,
};

console.log('\n=== VALIDATION CHECKS ===');
console.table(checks);

const passed = Object.values(checks).every(Boolean);

console.log(
  passed
    ? '\nEMPLOYMENT QUALITY REGRESSION: PASSED'
    : '\nEMPLOYMENT QUALITY REGRESSION: FAILED',
);

if (!passed) {
  process.exitCode = 1;
}
