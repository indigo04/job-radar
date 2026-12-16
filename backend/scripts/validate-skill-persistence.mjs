// Check dictionary reuse and skill relation changes in the isolated test database.
import 'reflect-metadata';

import assert from 'node:assert/strict';
import fs from 'node:fs';

import { randomUUID } from 'node:crypto';
import { NestFactory } from '@nestjs/core';

// Isolated test database.

assert.ok(process.env.DATABASE_URL);

const databaseUrl = new URL(process.env.DATABASE_URL);

assert.ok(['postgresql:', 'postgres:'].includes(databaseUrl.protocol));

assert.ok(['localhost', '127.0.0.1'].includes(databaseUrl.hostname));

assert.equal(databaseUrl.port, '5433');
assert.equal(databaseUrl.pathname, '/jobradar');

databaseUrl.pathname = '/jobradar_lease_test';
databaseUrl.search = '';

databaseUrl.searchParams.set('schema', 'public');

process.env.DATABASE_URL = databaseUrl.toString();
process.env.NOTIFICATIONS_ENABLED = 'false';

// This validator isolates scalar and skill writes from derived scoring.
process.env.MATCHING_PROFILE_JSON = '';
process.env.MATCHING_PROFILE_PATH = '';

const { AppModule } = await import('../dist/app.module.js');

const { PrismaService } = await import('../dist/prisma/prisma.service.js');

const { JobIngestionPersistenceService } =
  await import('../dist/internal-api/ingestion/job-ingestion-persistence.service.js');

const { ingestionJobSchema } =
  await import('../dist/internal-api/schemas/ingestion-job.schema.js');

const { readDatabaseTime } =
  await import('../dist/internal-api/lease/database-time.js');

// Stable baseline.

const BASELINE = '../scraper/diagnostics/jobico-final-baseline';

const EXPECTED_COUNTS = {
  DJINNI: 60,
  DOU: 21,
  JOBICO: 494,
};

const fixtures = new Map();

for (const [source, count] of Object.entries(EXPECTED_COUNTS)) {
  const filename = `${BASELINE}/` + `${source.toLowerCase()}-normalized.json`;

  const raw = JSON.parse(fs.readFileSync(filename, 'utf8'));

  assert.ok(Array.isArray(raw));
  assert.equal(raw.length, count);

  const jobs = raw.map((job) => ingestionJobSchema.parse(job));

  assert.ok(jobs.every((job) => job.source === source));

  assert.equal(new Set(jobs.map((job) => job.externalId)).size, count);

  fixtures.set(source, jobs);
}

const allJobs = [...fixtures.values()].flat();

const baselineSkills = new Set(allJobs.flatMap((job) => job.skills));

const baselineRelations = allJobs.reduce(
  (total, job) => total + job.skills.length,
  0,
);

assert.equal(allJobs.length, 575);

const checks = [];

const rollbackSignal = new Error('Intentional skill persistence rollback');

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

/** Compare stored skill links with the expected membership. */
function assertSkills(row, names) {
  const actual = row.skills.map((skill) => skill.name).sort();

  assert.deepStrictEqual(
    actual,
    [...names].sort(),
    `Skill relations mismatch: ${row.externalId}`,
  );
}

console.log(`Baseline: ${BASELINE}`);

console.log('\n=== BASELINE SKILL STATISTICS ===');

console.table(
  [...fixtures].map(([source, jobs]) => ({
    source,

    jobs: jobs.length,

    uniqueSkills: new Set(jobs.flatMap((job) => job.skills)).size,

    relations: jobs.reduce((total, job) => total + job.skills.length, 0),
  })),
);

console.table({
  jobs: allJobs.length,
  uniqueSkills: baselineSkills.size,
  relations: baselineRelations,
});

const app = await NestFactory.createApplicationContext(AppModule, {
  logger: false,
  abortOnError: false,
});

try {
  const prisma = app.get(PrismaService);

  const persistence = app.get(JobIngestionPersistenceService);

  // Verify the actual database before writes.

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

  async function assertEmptyDatabase() {
    assert.equal(await prisma.job.count(), 0);
    assert.equal(await prisma.skill.count(), 0);
    assert.equal(await prisma.scrapeRun.count(), 0);
    assert.equal(await prisma.notification.count(), 0);
  }

  await assertEmptyDatabase();

  const sourceSnapshots = await prisma.source.findMany({
    orderBy: { name: 'asc' },
  });

  assert.equal(sourceSnapshots.length, 3);

  try {
    await prisma.$transaction(
      async (tx) => {
        // Satisfy the persistence locking contract.
        // No other validator should run concurrently.

        const locked = await tx.$queryRaw`
          SELECT "id"
          FROM public.sources
          ORDER BY "id"
          FOR UPDATE
        `;

        assert.equal(locked.length, 3);

        const sources = new Map(
          (await tx.source.findMany()).map((source) => [source.name, source]),
        );

        const databaseTime = await readDatabaseTime(tx);

        const at = (seconds) =>
          new Date(databaseTime.getTime() - 120_000 + seconds * 1000);

        const t0 = at(0);
        const t1 = at(10);
        const t2 = at(20);
        const t3 = at(30);
        const t4 = at(40);
        const t5 = at(50);
        const t6 = at(60);

        const firstSeenIds = new Map();

        const getJob = (source, externalId) =>
          tx.job.findUniqueOrThrow({
            where: {
              sourceId_externalId: {
                sourceId: source.id,
                externalId,
              },
            },

            include: {
              skills: {
                orderBy: { name: 'asc' },
              },
            },
          });

        async function assertBaselineRelations(
          source,
          jobs,
          observedAt,
          replay = false,
        ) {
          const rows = await tx.job.findMany({
            where: {
              sourceId: source.id,
            },

            include: {
              skills: true,
            },
          });

          assert.equal(rows.length, jobs.length);

          const rowsByExternalId = new Map(
            rows.map((row) => [row.externalId, row]),
          );

          for (const input of jobs) {
            const row = rowsByExternalId.get(input.externalId);

            assert.ok(row);

            assertSkills(row, input.skills);

            assert.deepStrictEqual(row.firstSeenAt, t0);

            assert.deepStrictEqual(row.lastSeenAt, observedAt);

            const key = `${source.name}:${input.externalId}`;

            if (replay) {
              assert.equal(row.id, firstSeenIds.get(key));
            } else {
              firstSeenIds.set(key, row.id);
            }
          }
        }

        async function assertDictionary(names) {
          const rows = await tx.skill.findMany({
            select: {
              name: true,
            },
          });

          assert.equal(rows.length, names.size);

          assert.deepStrictEqual(
            rows.map((row) => row.name).sort(),
            [...names].sort(),
          );
        }

        // 1. Initial full ingestion.

        for (const [name, jobs] of fixtures) {
          const source = sources.get(name);

          assert.ok(source);

          const result = await persistence.persist(tx, source, jobs, t0);

          assertCounts(result, jobs.length, 0, 0);

          await assertBaselineRelations(source, jobs, t0);
        }

        assert.equal(await tx.job.count(), 575);

        await assertDictionary(baselineSkills);

        const initialRows = await tx.job.findMany({
          include: { skills: true },
        });

        assert.equal(
          initialRows.reduce((total, row) => total + row.skills.length, 0),
          baselineRelations,
        );

        const dictionaryBefore = await tx.skill.findMany({
          orderBy: { name: 'asc' },
        });

        markPassed('Created 575 jobs and exact baseline skill relations');

        // 2. Identical replay with reversed skills.

        for (const [name, jobs] of fixtures) {
          const source = sources.get(name);

          const reversed = jobs.map((job) => ({
            ...job,
            skills: [...job.skills].reverse(),
          }));

          assertCounts(
            await persistence.persist(tx, source, reversed, t1),
            0,
            0,
            jobs.length,
          );

          await assertBaselineRelations(source, jobs, t1, true);
        }

        assert.equal(await tx.job.count(), 575);

        assert.deepStrictEqual(
          await tx.skill.findMany({
            orderBy: { name: 'asc' },
          }),
          dictionaryBefore,
        );

        markPassed('Reordered skills replay: 575 unchanged jobs');

        // 3. Create a job using existing and new skills.

        const djinni = sources.get('DJINNI');
        const dou = sources.get('DOU');

        const original = fixtures
          .get('DJINNI')
          .find((job) => job.skills.length > 0);

        assert.ok(original);

        const originalRow = await getJob(djinni, original.externalId);

        const sharedSkill = original.skills[0];

        const newSkill = `test-skill-${randomUUID()}`;

        const dictionaryWithNewSkill = new Set([...baselineSkills, newSkill]);

        const sharedBefore = await tx.skill.findUniqueOrThrow({
          where: {
            name: sharedSkill,
          },
        });

        // Simulate metadata owned by another module.

        await tx.skill.update({
          where: {
            id: sharedBefore.id,
          },

          data: {
            category: 'TEST_CATEGORY',
          },
        });

        const peer = ingestionJobSchema.parse({
          ...fixtures.get('DOU')[0],

          externalId: `test-job-${randomUUID()}`,

          skills: [sharedSkill, newSkill],
        });

        assertCounts(await persistence.persist(tx, dou, [peer], t2), 1, 0, 0);

        const peerRow = await getJob(dou, peer.externalId);

        assertSkills(peerRow, peer.skills);

        assert.equal(
          peerRow.skills.find((skill) => skill.name === sharedSkill).id,
          sharedBefore.id,
        );

        assert.equal(
          (
            await tx.skill.findUniqueOrThrow({
              where: { name: sharedSkill },
            })
          ).category,
          'TEST_CATEGORY',
        );

        await assertDictionary(dictionaryWithNewSkill);

        assert.equal(await tx.job.count(), 576);

        markPassed('New job reuses existing dictionary skills');

        // 4. Skill-only update.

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

        const skillOnly = {
          ...original,
          skills: [newSkill],
        };

        assertCounts(
          await persistence.persist(tx, djinni, [skillOnly], t3),
          0,
          1,
          0,
        );

        const skillOnlyRow = await getJob(djinni, original.externalId);

        assertSkills(skillOnlyRow, [newSkill]);

        assert.equal(skillOnlyRow.title, original.title);

        assert.equal(skillOnlyRow.id, originalRow.id);

        assert.deepStrictEqual(skillOnlyRow.firstSeenAt, t0);

        assert.deepStrictEqual(skillOnlyRow.lastSeenAt, t3);

        assert.equal(skillOnlyRow.matchScore, 87);

        assert.deepStrictEqual(skillOnlyRow.matchDetails, { example: true });

        assert.equal(skillOnlyRow.isActive, false);

        markPassed('Skill-only change counted as one updated job');

        // 5. Scalar and skill changes together.

        const combined = {
          ...skillOnly,

          title: 'Updated developer vacancy',

          skills: [sharedSkill],
        };

        assertCounts(
          await persistence.persist(tx, djinni, [combined], t4),
          0,
          1,
          0,
        );

        const combinedRow = await getJob(djinni, original.externalId);

        assert.equal(combinedRow.title, combined.title);

        assertSkills(combinedRow, [sharedSkill]);

        markPassed('Scalar and skill changes counted exactly once');

        // 6. Remove all relations.

        const emptySkills = {
          ...combined,
          skills: [],
        };

        assertCounts(
          await persistence.persist(tx, djinni, [emptySkills], t5),
          0,
          1,
          0,
        );

        assertSkills(await getJob(djinni, original.externalId), []);

        // Other jobs sharing these skills
        // must remain unchanged.

        assert.deepStrictEqual(await getJob(dou, peer.externalId), peerRow);

        await assertDictionary(dictionaryWithNewSkill);

        markPassed(
          'Empty skill snapshot removes relations without deleting dictionary',
        );

        // 7. Partial and empty ingestion.

        const untouched = fixtures
          .get('DJINNI')
          .find((job) => job.externalId !== original.externalId);

        assert.ok(untouched);

        const untouchedBefore = await getJob(djinni, untouched.externalId);

        assertCounts(
          await persistence.persist(tx, djinni, [emptySkills], t6),
          0,
          0,
          1,
        );

        assertCounts(await persistence.persist(tx, djinni, [], t6), 0, 0, 0);

        assert.deepStrictEqual(
          await getJob(djinni, untouched.externalId),
          untouchedBefore,
        );

        assert.equal(await tx.job.count(), 576);

        await assertDictionary(dictionaryWithNewSkill);

        markPassed('Missing jobs and unchanged empty skills preserve state');

        // Verify no unrelated records were written.

        assert.equal(await tx.scrapeRun.count(), 0);

        assert.equal(await tx.notification.count(), 0);

        // Roll back all test writes.

        throw rollbackSignal;
      },
      {
        isolationLevel: 'ReadCommitted',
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

  // 8. Verify rollback.

  await assertEmptyDatabase();

  const relations = await prisma.$queryRaw`
    SELECT COUNT(*)::int AS "count"
    FROM public."_JobToSkill"
  `;

  assert.deepStrictEqual(relations, [{ count: 0 }]);

  assert.deepStrictEqual(
    await prisma.source.findMany({
      orderBy: { name: 'asc' },
    }),
    sourceSnapshots,
  );

  markPassed('Rollback removed jobs, dictionary and relations');

  assert.equal(checks.length, 8);

  console.log('\n=== SKILL PERSISTENCE VALIDATION SUMMARY ===');

  console.table(checks);

  console.log('\nSKILL PERSISTENCE VALIDATION: PASSED');
} finally {
  await app.close();
}
