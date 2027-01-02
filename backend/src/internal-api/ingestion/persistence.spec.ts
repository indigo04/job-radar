import { describe, it, expect, vi } from 'vitest';
import type { Prisma } from '../../generated/prisma/client.js';
import { ingestionJobSchema } from '../schemas/ingestion-job.schema.js';
import { mapJobSnapshot } from './job-snapshot.js';
import { JobPersistenceService } from './job-persistence.service.js';
import { SkillPersistenceService } from './skill-persistence.service.js';
import { JobIngestionPersistenceService } from './job-ingestion-persistence.service.js';

const source = { id: 's', name: 'DOU' } as const;
const now = new Date('2026-12-01');
const job = ingestionJobSchema.parse({
  externalId: '1',
  source: 'DOU',
  title: 'Dev',
  company: 'Test',
  description: 'Role',
  url: 'https://example.org',
  category: 'BACKEND',
  seniority: 'JUNIOR',
  workFormat: 'REMOTE',
  employmentType: 'FULL_TIME',
  englishLevel: 'B1',
  skills: ['SQL'],
});
const stored = {
  ...mapJobSnapshot(job),
  externalId: '1',
  id: 'j1',
  lastSeenAt: now,
  skills: [{ name: 'SQL' }],
};
function setup() {
  const jobs = new JobPersistenceService();
  const skills = new SkillPersistenceService();
  const scoreObserved = vi.fn();
  const enqueue = vi.fn();
  const combined = new JobIngestionPersistenceService(
    jobs,
    skills,
    { scoreObserved },
    { enqueue },
  );
  const records = {
    findMany: vi.fn().mockResolvedValue([stored]),
    update: vi.fn(),
    updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    createMany: vi.fn().mockResolvedValue({ count: 1 }),
  };
  const dictionary = {
    findMany: vi.fn().mockResolvedValue([{ id: 'sql', name: 'SQL' }]),
    createMany: vi.fn(),
  };
  const tx = {
    job: records,
    skill: dictionary,
  } as unknown as Prisma.TransactionClient;
  return {
    jobs,
    skills,
    combined,
    records,
    dictionary,
    tx,
    scoreObserved,
    enqueue,
  };
}
describe('Job and skill persistence', () => {
  it('reopens an unchanged closed publication without creating a new alert', async () => {
    const { combined, tx, records, enqueue } = setup();
    records.findMany.mockResolvedValueOnce([
      { ...stored, isActive: false, statusCheckResult: 'CLOSED' },
    ]);
    expect(await combined.persist(tx, source, [job], now)).toMatchObject({
      jobsUpdated: 1,
      jobsCreated: 0,
    });
    expect(records.update).toHaveBeenCalledWith({
      where: { id: stored.id },
      data: expect.objectContaining({
        isActive: true,
        statusCheckedAt: null,
        statusCheckResult: null,
        lastSeenAt: now,
      }),
    });
    expect(enqueue).toHaveBeenCalledWith(tx, source, [], now);
  });
  it.each([
    [null, '2026-12-01T00:00:00Z', false],
    ['2026-11-01', undefined, false],
    ['2026-11-30T00:00:00.001Z', '2026-12-01T00:00:00Z', false],
    ['2026-11-30', '2026-12-01T00:00:00Z', true],
    ['2026-11-01', '2026-12-01T00:00:00Z', true],
    ['2026-12-01', '2026-11-01T00:00:00Z', false],
  ] as const)(
    'compares publication dates %s to %s independently of first discovery',
    async (before, publishedAt, renewed) => {
      const { combined, tx, records, enqueue } = setup();
      records.findMany.mockResolvedValueOnce([
        { ...stored, publishedAt: before && new Date(before) },
      ]);
      const result = await combined.persist(
        tx,
        source,
        [{ ...job, publishedAt }],
        now,
      );
      expect(result.jobsUpdated).toBe(1);
      expect(records.update.mock.calls[0][0].data.openedBy).toEqual(
        renewed ? { deleteMany: {} } : undefined,
      );
      expect(enqueue).toHaveBeenCalledWith(
        tx,
        source,
        renewed ? ['1'] : [],
        now,
      );
    },
  );
  it.each([
    'ROBOTA_UA',
    'ASHBY_WEB3',
    'LEVER_WEB3',
    'JOBICO',
    'CAREERS',
    'WEB3_CAREER',
    'FIND_WEB3',
  ] as const)(
    'scores %s but alerts only after a prior success',
    async (name) => {
      for (const lastSuccessAt of [null, now]) {
        const { combined, tx, records, enqueue, scoreObserved } = setup();
        const provider = { id: 's', name, lastSuccessAt } as const;
        records.findMany.mockResolvedValueOnce([]);
        const result = await combined.persist(
          tx,
          provider,
          [{ ...job, source: provider.name }],
          now,
        );
        expect(result.jobsCreated).toBe(1);
        expect(scoreObserved).toHaveBeenCalledWith(tx, provider.id, ['1']);
        if (lastSuccessAt)
          expect(enqueue).toHaveBeenCalledWith(tx, provider, ['1'], now);
        else expect(enqueue).not.toHaveBeenCalled();
      }
    },
  );
  it('separates created, modified and unchanged snapshots and preserves firstSeenAt', async () => {
    const { jobs, tx, records } = setup();
    records.findMany.mockResolvedValue([
      stored,
      { ...stored, id: 'j2', externalId: '2' },
    ]);
    const result = await jobs.persistDetailed(
      tx,
      source,
      [
        job,
        { ...job, externalId: '2', title: 'Changed' },
        { ...job, externalId: '3' },
      ],
      now,
    );
    expect(result).toEqual({
      counts: { jobsFound: 3, jobsCreated: 1, jobsUpdated: 1, jobsSkipped: 1 },
      createdExternalIds: ['3'],
      updatedExternalIds: ['2'],
      republishedExternalIds: [],
    });
    expect(records.updateMany).toHaveBeenCalledWith({
      where: { sourceId: 's', id: { in: ['j1'] } },
      data: { lastSeenAt: now },
    });
    expect(records.update).toHaveBeenCalledWith({
      where: { id: 'j2' },
      data: { ...mapJobSnapshot(job), title: 'Changed', lastSeenAt: now },
    });
    expect(records.createMany).toHaveBeenCalledWith({
      data: [
        {
          ...mapJobSnapshot(job),
          externalId: '3',
          sourceId: 's',
          firstSeenAt: now,
          lastSeenAt: now,
        },
      ],
    });
  });
  it('rejects invalid timestamps, stale observations and inconsistent database write counts', async () => {
    const { jobs, tx, records } = setup();
    for (const date of [null as unknown as Date, new Date(NaN)])
      await expect(jobs.persist(tx, source, [job], date)).rejects.toThrow(
        'timestamp',
      );
    await expect(jobs.persist(tx, source, [job], new Date(0))).rejects.toThrow(
      'precedes',
    );
    records.updateMany.mockResolvedValue({ count: 0 });
    await expect(jobs.persist(tx, source, [job], now)).rejects.toThrow(
      'unchanged jobs',
    );
    records.findMany.mockResolvedValue([]);
    records.createMany.mockResolvedValue({ count: 0 });
    await expect(jobs.persist(tx, source, [job], now)).rejects.toThrow(
      'created jobs',
    );
  });
  it('detects a batch mutated by its caller during an asynchronous write', async () => {
    const { jobs, tx, records } = setup();
    const batch = [job];
    records.updateMany.mockImplementation(async () => {
      batch.push({ ...job, externalId: '2' });
      return { count: 1 };
    });
    await expect(jobs.persist(tx, source, batch, now)).rejects.toThrow(
      'Invalid job persistence counters',
    );
  });
  it('rejects mixed sources and duplicate IDs before reading', async () => {
    const { jobs, skills, tx, records } = setup();
    for (const batch of [[job, job], [{ ...job, source: 'DJINNI' as const }]]) {
      const message =
        batch.length === 1 ? 'source mismatch' : 'Duplicate external ID';
      await expect(jobs.persist(tx, source, batch, now)).rejects.toThrow(
        message,
      );
      await expect(skills.synchronize(tx, source, batch)).rejects.toThrow(
        message,
      );
    }
    expect(records.findMany).not.toHaveBeenCalled();
  });
  it('avoids redundant writes and removes stale relations without deleting skills', async () => {
    const { jobs, skills, tx, records, dictionary } = setup();
    await expect(jobs.persist(tx, source, [job], now)).resolves.toEqual({
      jobsFound: 1,
      jobsSkipped: 1,
      jobsCreated: 0,
      jobsUpdated: 0,
    });
    await expect(skills.synchronize(tx, source, [job])).resolves.toEqual({
      changedExternalIds: [],
    });
    expect(records.update).not.toHaveBeenCalled();
    await skills.synchronize(tx, source, [{ ...job, skills: [] }]);
    expect(records.update).toHaveBeenCalledWith({
      where: { id: 'j1' },
      data: { skills: { set: [] } },
    });
    expect(dictionary.findMany).not.toHaveBeenCalled();
  });
  it('creates only missing skills, rereads IDs and preserves incoming order', async () => {
    const { skills, tx, records, dictionary } = setup();
    dictionary.findMany
      .mockResolvedValueOnce([{ name: 'SQL', id: 'sql' }])
      .mockResolvedValueOnce([{ name: 'Node', id: 'node' }]);
    await expect(
      skills.synchronize(tx, source, [{ ...job, skills: ['SQL', 'Node'] }]),
    ).resolves.toEqual({ changedExternalIds: ['1'] });
    expect(dictionary.createMany).toHaveBeenCalledWith({
      data: [{ name: 'Node' }],
      skipDuplicates: true,
    });
    expect(records.update).toHaveBeenCalledWith({
      where: { id: 'j1' },
      data: { skills: { set: [{ id: 'sql' }, { id: 'node' }] } },
    });
  });
  it('chunks more than 500 distinct skills without redundant inserts', async () => {
    const { skills, tx, records, dictionary } = setup();
    const batch = Array.from({ length: 501 }, (_, i) => ({
      ...job,
      externalId: String(i),
      skills: ['skill' + i],
    }));
    records.findMany.mockResolvedValue(
      batch.map((item) => ({
        externalId: item.externalId,
        id: item.externalId,
        skills: [],
      })),
    );
    dictionary.findMany.mockImplementation(
      async ({ where }: { where: { name: { in: string[] } } }) =>
        where.name.in.map((name) => ({ name, id: name })),
    );
    const result = await skills.synchronize(tx, source, batch);
    expect(result.changedExternalIds).toEqual(
      batch.map((item) => item.externalId),
    );
    expect(dictionary.findMany).toHaveBeenCalledTimes(2);
    expect(dictionary.createMany).not.toHaveBeenCalled();
    expect(records.update).toHaveBeenCalledTimes(501);
  });
  it('fails closed on missing jobs or unresolved dictionary entries', async () => {
    const { skills, tx, records, dictionary } = setup();
    records.findMany.mockResolvedValueOnce([]);
    await expect(skills.synchronize(tx, source, [job])).rejects.toThrow(
      'Job must exist',
    );
    const batch = [{ ...job, skills: ['Node'] }];
    dictionary.findMany.mockResolvedValue([]);
    await expect(skills.synchronize(tx, source, batch)).rejects.toThrow(
      'Incomplete skill dictionary',
    );
    dictionary.findMany.mockResolvedValue([{ name: 'Node', id: '' }]);
    await expect(skills.synchronize(tx, source, batch)).rejects.toThrow(
      'Skill dictionary resolution failed',
    );
    expect(records.update).not.toHaveBeenCalled();
  });
  it('scores observed IDs after syncing skills and keeps counters independent of the rank', async () => {
    const { combined, tx, scoreObserved, skills } = setup();
    const sync = vi.spyOn(skills, 'synchronize');
    await expect(combined.persist(tx, source, [job], now)).resolves.toEqual({
      jobsFound: 1,
      jobsCreated: 0,
      jobsUpdated: 0,
      jobsSkipped: 1,
    });
    expect(scoreObserved).toHaveBeenCalledWith(tx, source.id, [job.externalId]);
    expect(sync.mock.invocationCallOrder[0]).toBeLessThan(
      scoreObserved.mock.invocationCallOrder[0],
    );
  });

  it('counts a skill-only update once and rejects impossible combined counts', async () => {
    const { jobs, skills, combined, tx, enqueue, scoreObserved } = setup();
    vi.spyOn(jobs, 'persistDetailed').mockResolvedValue({
      counts: { jobsFound: 4, jobsCreated: 1, jobsUpdated: 1, jobsSkipped: 2 },
      createdExternalIds: ['1'],
      updatedExternalIds: ['2'],
      republishedExternalIds: [],
    });
    const sync = vi
      .spyOn(skills, 'synchronize')
      .mockResolvedValue({ changedExternalIds: ['1', '2', '3'] });
    await expect(combined.persist(tx, source, [], now)).resolves.toEqual({
      jobsFound: 4,
      jobsCreated: 1,
      jobsUpdated: 2,
      jobsSkipped: 1,
    });
    expect(enqueue).toHaveBeenCalledWith(tx, source, ['1'], now);
    expect(enqueue).toHaveBeenCalledAfter(scoreObserved);
    sync.mockResolvedValue({ changedExternalIds: ['3', '4', '5'] });
    await expect(combined.persist(tx, source, [], now)).rejects.toThrow(
      'Invalid combined persistence counters',
    );
  });
});

it('does not touch unrelated rows when inserting a new batch', async () => {
  const { jobs, tx, records } = setup();
  records.findMany.mockResolvedValue([]);
  await expect(jobs.persist(tx, source, [job], now)).resolves.toEqual({
    jobsFound: 1,
    jobsCreated: 1,
    jobsUpdated: 0,
    jobsSkipped: 0,
  });
  expect(records.updateMany).not.toHaveBeenCalled();
});
