// Exercise job snapshot updates and observation timestamps in the isolated test database.
import 'reflect-metadata';

import assert from 'node:assert/strict';

import fs from 'node:fs';

import { randomUUID } from 'node:crypto';

import { NestFactory } from '@nestjs/core';

// ================================================
// Isolated test database configuration.
// ================================================

assert.ok(process.env.DATABASE_URL, 'DATABASE_URL is missing');

const databaseUrl = new URL(process.env.DATABASE_URL);

assert.ok(['postgresql:', 'postgres:'].includes(databaseUrl.protocol));

assert.ok(['localhost', '127.0.0.1'].includes(databaseUrl.hostname));

assert.equal(databaseUrl.port, '5433');

assert.equal(databaseUrl.pathname, '/jobradar');

databaseUrl.pathname = '/jobradar_lease_test';

databaseUrl.search = '';

databaseUrl.searchParams.set('schema', 'public');

process.env.DATABASE_URL = databaseUrl.toString();

const { AppModule } = await import('../dist/app.module.js');

const { PrismaService } = await import('../dist/prisma/prisma.service.js');

const { JobPersistenceService } =
  await import('../dist/internal-api/ingestion/job-persistence.service.js');

const { ingestionJobSchema } =
  await import('../dist/internal-api/schemas/ingestion-job.schema.js');

const { readDatabaseTime } =
  await import('../dist/internal-api/lease/database-time.js');

const BASELINE = '../scraper/diagnostics/jobico-final-baseline';

const EXPECTED_COUNTS = {
  DJINNI: 60,
  DOU: 21,
  JOBICO: 494,
};

const SOURCES = Object.keys(EXPECTED_COUNTS);

const fixtures = new Map();

const checks = [];

const rollbackSignal = new Error('Intentional test transaction rollback');

for (const source of SOURCES) {
  const filename = `${BASELINE}/` + `${source.toLowerCase()}-normalized.json`;

  const raw = JSON.parse(fs.readFileSync(filename, 'utf8'));

  assert.ok(Array.isArray(raw));

  assert.equal(raw.length, EXPECTED_COUNTS[source]);

  const jobs = raw.map((job) => ingestionJobSchema.parse(job));

  assert.ok(jobs.every((job) => job.source === source));

  assert.equal(new Set(jobs.map((job) => job.externalId)).size, jobs.length);

  fixtures.set(source, jobs);
}

/** Record a completed scenario after its assertions succeed. */
function markPassed(name) {
  checks.push({
    check: name,
    status: 'PASSED',
  });

  console.log(`[PASS] ${name}`);
}

/** Compare observed write counters with the expected partition. */
function assertCounts(result, created, updated, skipped) {
  assert.deepStrictEqual(result, {
    jobsFound: created + updated + skipped,

    jobsCreated: created,
    jobsUpdated: updated,
    jobsSkipped: skipped,
  });
}

/** Compare the stored vacancy and its timestamps with the input snapshot. */
function assertStoredJob(row, input) {
  const requiredFields = [
    'externalId',
    'title',
    'company',
    'description',
    'url',
    'category',
    'seniority',
    'workFormat',
    'employmentType',
    'englishLevel',
  ];

  for (const field of requiredFields) {
    assert.equal(row[field], input[field], `Field mismatch: ${field}`);
  }

  const optionalFields = [
    'companyLogo',
    'location',
    'experienceYears',
    'currency',
  ];

  for (const field of optionalFields) {
    assert.equal(
      row[field],
      input[field] ?? null,
      `Optional field mismatch: ${field}`,
    );
  }

  for (const field of ['salaryMin', 'salaryMax']) {
    assert.equal(
      row[field] === null ? null : Number(row[field].toString()),

      input[field] ?? null,

      `Decimal mismatch: ${field}`,
    );
  }

  assert.equal(
    row.publishedAt?.toISOString() ?? null,

    input.publishedAt ? new Date(input.publishedAt).toISOString() : null,
  );
}

const app = await NestFactory.createApplicationContext(AppModule, {
  logger: false,
  abortOnError: false,
});

try {
  const prisma = app.get(PrismaService);

  const persistence = app.get(JobPersistenceService);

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

  assert.equal(await prisma.job.count(), 0, 'Expected empty test jobs table');

  assert.equal(await prisma.skill.count(), 0);
  assert.equal(await prisma.scrapeRun.count(), 0);
  assert.equal(await prisma.notification.count(), 0);

  const sourceSnapshots = await prisma.source.findMany({
    orderBy: { name: 'asc' },
  });

  assert.equal(sourceSnapshots.length, 3);

  try {
    await prisma.$transaction(
      async (tx) => {
        const sources = new Map();

        for (const name of SOURCES) {
          const source = await tx.source.findUniqueOrThrow({
            where: { name },
          });

          sources.set(name, source);
        }

        // Fixed test timestamps, all in the past.

        const databaseTime = await readDatabaseTime(tx);

        const at = (seconds) =>
          new Date(databaseTime.getTime() - 60_000 + seconds * 1000);

        const t0 = at(0);
        const t1 = at(10);
        const t2 = at(20);
        const t3 = at(30);
        const t4 = at(40);

        const firstSeenIds = new Map();

        const getJob = (source, externalId) =>
          tx.job.findUniqueOrThrow({
            where: {
              sourceId_externalId: {
                sourceId: source.id,
                externalId,
              },
            },
          });

        // =========================================
        // 1. Persist all 575 baseline vacancies.
        // =========================================

        for (const name of SOURCES) {
          const source = sources.get(name);

          const jobs = fixtures.get(name);

          const result = await persistence.persist(tx, source, jobs, t0);

          assertCounts(result, jobs.length, 0, 0);

          const rows = await tx.job.findMany({
            where: {
              sourceId: source.id,
            },
          });

          assert.equal(rows.length, jobs.length);

          const byExternalId = new Map(
            rows.map((row) => [row.externalId, row]),
          );

          for (const input of jobs) {
            const row = byExternalId.get(input.externalId);

            assert.ok(row);

            assertStoredJob(row, input);

            assert.equal(row.sourceId, source.id);

            assert.equal(row.isActive, true);

            assert.equal(row.matchScore, null);

            assert.equal(row.matchDetails, null);

            assert.deepStrictEqual(row.firstSeenAt, t0);

            assert.deepStrictEqual(row.lastSeenAt, t0);

            firstSeenIds.set(`${name}:${input.externalId}`, row.id);
          }
        }

        assert.equal(await tx.job.count(), 575);

        markPassed('Created 575 baseline vacancies with correct scalar fields');

        // =========================================
        // 2. Identical replay.
        // =========================================

        for (const name of SOURCES) {
          const source = sources.get(name);

          const jobs = fixtures.get(name);

          const result = await persistence.persist(tx, source, jobs, t1);

          assertCounts(result, 0, 0, jobs.length);

          const rows = await tx.job.findMany({
            where: {
              sourceId: source.id,
            },
          });

          assert.equal(rows.length, jobs.length);

          const inputsById = new Map(
            jobs.map((input) => [input.externalId, input]),
          );

          for (const row of rows) {
            const input = inputsById.get(row.externalId);

            assert.ok(input);

            assertStoredJob(row, input);

            assert.equal(row.id, firstSeenIds.get(`${name}:${row.externalId}`));

            assert.deepStrictEqual(row.firstSeenAt, t0);

            assert.deepStrictEqual(row.lastSeenAt, t1);
          }
        }

        assert.equal(await tx.job.count(), 575);

        markPassed('Identical replay: 575 unchanged jobs, no duplicates');

        // =========================================
        // 3. Update changed scalar fields.
        // =========================================

        const djinni = sources.get('DJINNI');

        const original = fixtures.get('DJINNI')[0];

        const originalRow = await getJob(djinni, original.externalId);

        // Simulate fields owned by another module.

        await tx.job.update({
          where: {
            id: originalRow.id,
          },

          data: {
            matchScore: 87,

            matchDetails: {
              example: true,
            },

            isActive: false,
          },
        });

        const changed = ingestionJobSchema.parse({
          ...original,

          title: 'Updated developer title',

          description: 'Updated vacancy description',

          companyLogo: 'https://example.com/logo.png',

          location: 'Ukraine',

          experienceYears: 0,

          salaryMin: 1200.25,
          salaryMax: 1500.75,
          currency: 'USD',

          publishedAt: '2026-12-08T10:00:00Z',
        });

        const update = await persistence.persist(tx, djinni, [changed], t2);

        assertCounts(update, 0, 1, 0);

        const updatedRow = await getJob(djinni, original.externalId);

        assertStoredJob(updatedRow, changed);

        assert.equal(updatedRow.id, originalRow.id);

        assert.deepStrictEqual(updatedRow.firstSeenAt, t0);

        assert.deepStrictEqual(updatedRow.lastSeenAt, t2);

        assert.equal(updatedRow.matchScore, 87);

        assert.deepStrictEqual(updatedRow.matchDetails, { example: true });

        assert.equal(updatedRow.isActive, false);

        assert.equal(await tx.job.count(), 575);

        markPassed(
          'Updated content while preserving identity and matching fields',
        );

        // =========================================
        // 4. Clear removed optional fields.
        // =========================================

        const withoutOptional = {
          ...changed,
        };

        const removedFields = [
          'companyLogo',
          'location',
          'experienceYears',
          'salaryMin',
          'salaryMax',
          'currency',
          'publishedAt',
        ];

        for (const field of removedFields) {
          delete withoutOptional[field];
        }

        const cleared = await persistence.persist(
          tx,
          djinni,
          [ingestionJobSchema.parse(withoutOptional)],
          t3,
        );

        assertCounts(cleared, 0, 1, 0);

        const clearedRow = await getJob(djinni, original.externalId);

        for (const field of removedFields) {
          assert.equal(clearedRow[field], null);
        }

        assertStoredJob(clearedRow, withoutOptional);

        assert.equal(clearedRow.matchScore, 87);

        assert.deepStrictEqual(clearedRow.firstSeenAt, t0);

        assert.deepStrictEqual(clearedRow.lastSeenAt, t3);

        markPassed('Removed optional fields are persisted as null');

        // =========================================
        // 5. Missing vacancies remain unchanged.
        // =========================================

        const untouchedInput = fixtures.get('DJINNI')[1];

        const untouchedBefore = await getJob(djinni, untouchedInput.externalId);

        const subset = await persistence.persist(
          tx,
          djinni,
          [withoutOptional],
          t4,
        );

        assertCounts(subset, 0, 0, 1);

        const empty = await persistence.persist(tx, djinni, [], t4);

        assertCounts(empty, 0, 0, 0);

        const untouchedAfter = await getJob(djinni, untouchedInput.externalId);

        assert.deepStrictEqual(untouchedAfter, untouchedBefore);

        assert.equal(await tx.job.count(), 575);

        markPassed(
          'Partial and empty snapshots do not deactivate missing jobs',
        );

        // =========================================
        // 6. Same externalId in different sources.
        // =========================================

        const dou = sources.get('DOU');

        const sharedId = `test-${randomUUID()}`;

        const sharedDjinni = {
          ...original,

          externalId: sharedId,
        };

        const sharedDou = {
          ...fixtures.get('DOU')[0],

          externalId: sharedId,
        };

        assertCounts(
          await persistence.persist(tx, djinni, [sharedDjinni], t4),
          1,
          0,
          0,
        );

        assertCounts(
          await persistence.persist(tx, dou, [sharedDou], t4),
          1,
          0,
          0,
        );

        const separateRows = await tx.job.findMany({
          where: {
            externalId: sharedId,
          },
        });

        assert.equal(separateRows.length, 2);

        assert.equal(new Set(separateRows.map((row) => row.id)).size, 2);

        assert.equal(new Set(separateRows.map((row) => row.sourceId)).size, 2);

        assert.equal(await tx.job.count(), 577);

        markPassed('Cross-source external IDs remain independent');

        // =========================================
        // 7. Reject invalid persistence input.
        // =========================================

        const beforeInvalid = await getJob(djinni, original.externalId);

        await assert.rejects(
          () => persistence.persist(tx, djinni, [original, original], t4),
          /Duplicate external ID/,
        );

        await assert.rejects(
          () => persistence.persist(tx, djinni, [sharedDou], t4),
          /Job source mismatch/,
        );

        await assert.rejects(
          () => persistence.persist(tx, djinni, [original], new Date(NaN)),
          /Invalid job observation timestamp/,
        );

        await assert.rejects(
          () => persistence.persist(tx, djinni, [original], t0),
          /Job observation precedes its lastSeenAt/,
        );

        assert.deepStrictEqual(
          await getJob(djinni, original.externalId),
          beforeInvalid,
        );

        assert.equal(await tx.job.count(), 577);

        assert.equal(await tx.skill.count(), 0);

        assert.equal(await tx.notification.count(), 0);

        markPassed(
          'Duplicate, mismatched and stale inputs rejected without writes',
        );

        // =========================================
        // Intentional rollback of all test writes.
        // =========================================

        throw rollbackSignal;
      },
      {
        maxWait: 5000,
        timeout: 120_000,
      },
    );

    throw new Error('Expected transaction rollback');
  } catch (error) {
    if (error !== rollbackSignal) {
      throw error;
    }
  }

  // ===============================================
  // 8. Verify rollback from outside transaction.
  // ===============================================

  assert.equal(await prisma.job.count(), 0);

  assert.equal(await prisma.skill.count(), 0);

  assert.equal(await prisma.scrapeRun.count(), 0);

  assert.equal(await prisma.notification.count(), 0);

  assert.deepStrictEqual(
    await prisma.source.findMany({
      orderBy: { name: 'asc' },
    }),
    sourceSnapshots,
  );

  markPassed('Transaction rollback removed all test writes');

  assert.equal(checks.length, 8);

  console.log('\n=== JOB PERSISTENCE VALIDATION SUMMARY ===');

  console.table(checks);

  console.log('\nJOB PERSISTENCE VALIDATION: PASSED');
} finally {
  await app.close();
}
