// Compare work location classifications across saved diagnostic runs.
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

const [
  stage,
  baseline,
  replay,
  ...expectedArgs
] = process.argv.slice(2);

if (!stage || !baseline || !replay) {
  throw new Error('Missing validation arguments');
}

const expected = new Map(
  expectedArgs.map(arg => {
    const [id, format] = arg.split('=');

    if (
      !id ||
      !['REMOTE', 'HYBRID', 'OFFICE', 'UNKNOWN']
        .includes(format)
    ) {
      throw new Error(`Invalid expected change: ${arg}`);
    }

    return [id, format];
  }),
);

const sources = [
  ['jobico', 494],
  ['djinni', 60],
  ['dou', 21],
];

const changes = [];
const unexpectedChanges = [];
const nonWorkFormatChanges = [];
const identityMismatches = [];
const countMismatches = [];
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
    REMOTE: 0,
    HYBRID: 0,
    OFFICE: 0,
    UNKNOWN: 0,
  };

  for (const job of jobs) {
    counts[job.workFormat]++;
  }

  return counts;
}

console.log('Stage:', stage);
console.log('Baseline:', baseline);
console.log('Replay:', replay);

for (const [source, count] of sources) {
  const filename = `${source}-normalized.json`;

  const before = read(baseline, filename);
  const after = read(replay, filename);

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
      workFormat: beforeFormat,
      ...beforeFields
    } = previous;

    const {
      workFormat: afterFormat,
      ...afterFields
    } = current;

    if (
      !isDeepStrictEqual(
        beforeFields,
        afterFields,
      )
    ) {
      nonWorkFormatChanges.push({
        source,
        externalId: current.externalId,
      });
    }

    if (beforeFormat === afterFormat) {
      continue;
    }

    const expectedFormat =
      source === 'jobico'
        ? expected.get(current.externalId)
        : undefined;

    const row = {
      source,
      externalId: current.externalId,
      company: current.company,
      title: current.title,
      before: beforeFormat,
      after: afterFormat,
      expected: expectedFormat,
    };

    changes.push(row);

    if (
      beforeFormat === 'UNKNOWN' &&
      afterFormat === expectedFormat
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
  });

  console.log(
    `\n=== ${source.toUpperCase()} DISTRIBUTION ===`,
  );

  console.table({
    before: distribution(before),
    after: distribution(after),
  });
}

console.log('\n=== REGRESSION SUMMARY ===');
console.table(summaries);

console.log('\n=== WORK FORMAT CHANGES ===');
console.table(changes);

console.log('\n=== UNEXPECTED CHANGES ===');
console.table(unexpectedChanges);

console.log('\n=== NON-WORK-FORMAT CHANGES ===');
console.table(nonWorkFormatChanges);

console.log('\n=== IDENTITY MISMATCHES ===');
console.table(identityMismatches);

console.log('\n=== COUNT MISMATCHES ===');
console.table(countMismatches);

console.log('\n=== MISSING TARGET FIXES ===');
console.table(
  [...expected.entries()]
    .filter(([id]) => !passedTargets.has(id))
    .map(([externalId, format]) => ({
      externalId,
      expected: format,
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

  noNonWorkFormatChanges:
    nonWorkFormatChanges.length === 0,
};

console.log('\n=== VALIDATION CHECKS ===');
console.table(checks);

const passed = Object.values(checks).every(Boolean);

console.log(
  `\n${stage} REGRESSION: ${passed ? 'PASSED' : 'FAILED'}`,
);

if (!passed) {
  process.exitCode = 1;
}
