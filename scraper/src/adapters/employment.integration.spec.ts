import 'reflect-metadata';

import type { INestApplicationContext } from '@nestjs/common';

import { NestFactory } from '@nestjs/core';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AppModule } from '../app.module.js';

import { EmploymentType } from '../common/enums/job.enums.js';

import { DjinniNormalizer } from './djinni/djinni.normalizer.js';

import { DouNormalizer } from './dou/dou.normalizer.js';

import type { DjinniRawJob } from './djinni/djinni.schema.js';

import type { DouRawJob } from './dou/dou.schema.js';

const U = EmploymentType.UNKNOWN;
const F = EmploymentType.FULL_TIME;
const C = EmploymentType.CONTRACT;
const I = EmploymentType.INTERNSHIP;

type SharedCase = [
  name: string,
  title: string,
  description: string,
  expected: EmploymentType,
];

const sharedCases: SharedCase[] = [
  [
    'preserves unknown without evidence',
    'Software Developer',
    'Knowledge of React',
    U,
  ],
  [
    'extracts full-time employment',
    'Software Developer',
    'Full-time position',
    F,
  ],
  [
    'recognizes internship from title',
    'Intern Full Stack Engineer (React + Node)',
    'Knowledge of React',
    I,
  ],
  [
    'combines compatible title and description',
    'Software Developer (Full-time)',
    'Contract-based position',
    C,
  ],
  [
    'detects title-description workload conflict',
    'Part-time React Developer',
    'Full-time position',
    U,
  ],
  [
    'does not invent workload for alternatives',
    'Software Developer',
    'Full-time or part-time',
    U,
  ],
  [
    'preserves contract with workload alternatives',
    'Software Developer',
    'Contract-based position. Full-time or part-time.',
    C,
  ],
  [
    'preserves unknown for competing specific types',
    'Software Developer',
    'Internship or contract position',
    U,
  ],
];

function createDjinniJob(
  title: string,
  description: string,
  employmentType?: string,
): DjinniRawJob {
  return {
    '@type': 'JobPosting',

    identifier: 123456,

    title,
    description,

    url: 'https://djinni.co/jobs/123456-software-developer/',

    hiringOrganization: {
      name: 'Test Company',
    },

    ...(employmentType !== undefined ? { employmentType } : {}),
  };
}

function createDouJob(title: string, description: string): DouRawJob {
  return {
    externalId: '123456',

    title,
    company: 'Test Company',

    url: 'https://jobs.dou.ua/companies/test-company/vacancies/123456/',

    description,
    shortDescription: description,

    dateText: '6 грудня',
    isHot: false,

    publishedAt: '2026-12-06T10:00:00.000Z',

    searchCategories: [],
    searchKeywords: [],
    experienceRanges: [],
  };
}

describe('EmploymentType adapter integration', () => {
  let app: INestApplicationContext;

  let djinniNormalizer: DjinniNormalizer;
  let douNormalizer: DouNormalizer;

  beforeAll(async () => {
    app = await NestFactory.createApplicationContext(AppModule, {
      logger: false,
    });

    djinniNormalizer = app.get(DjinniNormalizer);

    douNormalizer = app.get(DouNormalizer);
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('Djinni extraction without metadata', () => {
    it.each(sharedCases)('%s', (_name, title, description, expected) => {
      const job = createDjinniJob(title, description);

      expect(djinniNormalizer.normalize(job).employmentType).toBe(expected);
    });
  });

  describe('DOU shared resolution policy', () => {
    it.each(sharedCases)('%s', (_name, title, description, expected) => {
      const job = createDouJob(title, description);

      expect(douNormalizer.normalize(job).employmentType).toBe(expected);
    });
  });

  describe('Djinni metadata resolution', () => {
    type MetadataCase = [
      name: string,
      metadata: string,
      description: string,
      expected: EmploymentType,
    ];

    const cases: MetadataCase[] = [
      [
        'preserves metadata without extraction',
        'FULL_TIME',
        'Knowledge of React',
        F,
      ],
      [
        'normalizes CONTRACTOR metadata alias',
        'CONTRACTOR',
        'Knowledge of React',
        C,
      ],
      [
        'falls back from unsupported metadata',
        'UNSUPPORTED_TYPE',
        'Paid internship',
        I,
      ],
      ['preserves metadata agreement', 'FULL_TIME', 'Full-time position', F],
      ['detects incompatible workloads', 'FULL_TIME', 'Part-time position', U],
      [
        'resolves compatible full-time contract',
        'FULL_TIME',
        'Long-term B2B cooperation',
        C,
      ],
      [
        'resolves compatible full-time internship',
        'FULL_TIME',
        'Paid internship',
        I,
      ],
      [
        'resolves compatible part-time contract',
        'CONTRACT',
        'Part-time position',
        C,
      ],
      [
        'detects hidden workload conflict',
        'FULL_TIME',
        'Part-time role. Contract-based position.',
        U,
      ],
      [
        'resolves workload alternatives using metadata',
        'FULL_TIME',
        'Full-time or part-time',
        F,
      ],
      [
        'does not hide internal extraction conflicts',
        'FULL_TIME',
        'Full-time position. Part-time role.',
        U,
      ],
      [
        'detects competing specific employment types',
        'CONTRACT',
        'Paid internship',
        U,
      ],
    ];

    it.each(cases)('%s', (_name, metadata, description, expected) => {
      const job = createDjinniJob('Software Developer', description, metadata);

      expect(djinniNormalizer.normalize(job).employmentType).toBe(expected);
    });
  });
});
