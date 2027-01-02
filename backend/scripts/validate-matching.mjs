// Check ingestion, rescoring after a criteria change, and idempotency on all baseline jobs.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MatchingService } from '../dist/matching/matching.service.js';
import {
  fixtures,
  getSource,
  withIngestionFixture,
} from './ingestion-http-fixture.mjs';

await withIngestionFixture(async ({ prisma, matching, persistence }) => {
  for (const [name, jobs] of fixtures) {
    const source = await getSource(name);
    await prisma.$transaction(
      (tx) => persistence.persist(tx, source, jobs, new Date()),
      { timeout: 60_000 },
    );
  }
  assert.equal(
    await prisma.job.count({ where: { matchScore: { not: null } } }),
    575,
  );
  assert.deepEqual(await matching.rescore(), { examined: 575, updated: 0 });
  const row = await prisma.job.findFirstOrThrow();
  assert.equal(row.matchDetails.role, 'FRONTEND');
  await prisma.job.update({
    where: { id: row.id },
    data: { matchScore: 0, matchDetails: { version: 0 } },
  });
  assert.deepEqual(await matching.rescore(), { examined: 575, updated: 1 });
  const restored = await prisma.job.findUniqueOrThrow({
    where: { id: row.id },
  });
  assert.deepEqual(restored.matchDetails, row.matchDetails);
  assert.equal(restored.matchScore, row.matchScore);
  assert.deepEqual(restored.lastSeenAt, row.lastSeenAt);
  // Run the exact deployment entry point against the guarded, isolated fixture.
  assert.equal(new URL(process.env.DATABASE_URL).pathname, '/jobradar_lease_test');
  const upgrade = () => execFileSync(process.execPath,
    ['dist/matching/rescore.js', '--if-stale'], {encoding:'utf8'});
  assert.doesNotMatch(upgrade(), /examined/);
  await prisma.job.update({where:{id:row.id},data:{ matchDetails:{version:0} }});
  assert.match(upgrade(), /examined: 575, updated: 1/);
  assert.equal(await prisma.notification.count(), 0);
  const directory = await mkdtemp(join(tmpdir(), 'jobradar-matching-'));
  try {
    const path = join(directory, 'profile.json');
    await writeFile(
      path,
      JSON.stringify({
        sharedSkills: [],
        tracks: [{ role: 'BLOCKCHAIN', skills: ['Solidity'] }],
      }),
    );
    const changed = new MatchingService(
      { get: (key) => key === 'MATCHING_PROFILE_PATH' ? path : undefined },
      prisma,
    );
    assert.deepEqual(await changed.rescore(), { examined: 575, updated: 575 });
    const reranked = await prisma.job.findUniqueOrThrow({
      where: { id: row.id },
    });
    assert.equal(reranked.matchDetails.role, 'BLOCKCHAIN');
    assert.deepEqual(reranked.lastSeenAt, row.lastSeenAt);
    assert.deepEqual(await changed.rescore(), { examined: 575, updated: 0 });
  } finally {
    await rm(directory, { recursive: true });
  }
  console.log(
    'Verified persisted explanations, repeat scoring and repair across all 575 vacancies.',
  );
});
