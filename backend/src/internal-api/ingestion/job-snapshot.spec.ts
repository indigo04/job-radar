import { describe, expect, it } from 'vitest';

import { Prisma } from '../../generated/prisma/client.js';

import { ingestionJobSchema } from '../schemas/ingestion-job.schema.js';

import { mapJobSnapshot, hasJobSnapshotChanged } from './job-snapshot.js';

const job = ingestionJobSchema.parse({
  source: 'DJINNI',
  externalId: '123',

  title: 'Junior Developer',
  company: 'Example Company',
  description: 'React development',

  url: 'https://example.com/jobs/123/',

  category: 'FRONTEND',
  seniority: 'JUNIOR',
  workFormat: 'REMOTE',
  employmentType: 'FULL_TIME',
  englishLevel: 'B1',

  skills: ['React'],
});

describe('Job snapshot mapping', () => {
  it('maps missing optional fields to null', () => {
    const snapshot = mapJobSnapshot(job);

    expect(snapshot).toMatchObject({
      companyLogo: null,
      location: null,
      experienceYears: null,
      salaryMin: null,
      salaryMax: null,
      currency: null,
      publishedAt: null,
    });
  });

  it('preserves zero values', () => {
    const snapshot = mapJobSnapshot({
      ...job,

      experienceYears: 0,
      salaryMin: 0,
      salaryMax: 0,
    });

    expect(snapshot.experienceYears).toBe(0);

    expect(snapshot.salaryMin?.equals(0)).toBe(true);

    expect(snapshot.salaryMax?.equals(0)).toBe(true);
  });

  it('compares Decimal and Date values rather than references', () => {
    const first = mapJobSnapshot({
      ...job,

      salaryMin: 1000,

      publishedAt: '2026-12-08T12:00:00Z',
    });

    const second = mapJobSnapshot({
      ...job,

      salaryMin: 1000,

      publishedAt: '2026-12-08T14:00:00+02:00',
    });

    expect(first.salaryMin).toBeInstanceOf(Prisma.Decimal);

    expect(first.salaryMin).not.toBe(second.salaryMin);

    expect(hasJobSnapshotChanged(first, second)).toBe(false);
  });

  const existing = mapJobSnapshot({
    ...job,

    salaryMin: 500,

    location: 'Ukraine',

    publishedAt: '2026-12-08T12:00:00Z',
  });

  it.each([
    [
      'title',
      {
        ...existing,
        title: 'Middle Developer',
      },
    ],
    [
      'salary',
      {
        ...existing,
        salaryMin: new Prisma.Decimal('750'),
      },
    ],
    [
      'publication date',
      {
        ...existing,

        publishedAt: new Date('2026-12-09T12:00:00Z'),
      },
    ],
    [
      'removed optional field',
      {
        ...existing,
        location: null,
      },
    ],
  ] as const)('detects changed %s', (_name, incoming) => {
    expect(hasJobSnapshotChanged(existing, incoming)).toBe(true);
  });

  it('excludes identity and skill relations from scalar snapshot', () => {
    const snapshot = mapJobSnapshot(job);

    expect(snapshot).not.toHaveProperty('source');

    expect(snapshot).not.toHaveProperty('externalId');

    expect(snapshot).not.toHaveProperty('skills');

    expect(snapshot).not.toHaveProperty('matchScore');

    expect(snapshot).not.toHaveProperty('firstSeenAt');
  });
});
