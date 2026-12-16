import 'reflect-metadata';

import type { INestApplicationContext } from '@nestjs/common';

import { NestFactory } from '@nestjs/core';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AppModule } from '../app.module.js';

import { JobCategory } from '../common/enums/job.enums.js';

import { DjinniNormalizer } from './djinni/djinni.normalizer.js';

import { DouNormalizer } from './dou/dou.normalizer.js';

import type { DjinniRawJob } from './djinni/djinni.schema.js';

import type { DouRawJob } from './dou/dou.schema.js';

const FE = JobCategory.FRONTEND;
const BE = JobCategory.BACKEND;
const FS = JobCategory.FULLSTACK;
const BC = JobCategory.BLOCKCHAIN;
const O = JobCategory.OTHER;

const fullstackDescription = [
  'Responsibilities:',
  'Develop backend services',
  'Build frontend interfaces',
].join('\n');

type SharedCase = [
  name: string,
  title: string,
  description: string,
  expected: JobCategory,
];

const sharedCases: SharedCase[] = [
  [
    'recognizes frontend title',
    'Junior Frontend Developer',
    'Knowledge of React',
    FE,
  ],
  [
    'recognizes backend title',
    'Node.js Backend Developer',
    'Knowledge of TypeScript',
    BE,
  ],
  [
    'recognizes fullstack title',
    'Junior Full Stack Developer',
    'Knowledge of React and Node.js',
    FS,
  ],
  [
    'recognizes blockchain title',
    'Solidity Developer',
    'Knowledge of Ethereum',
    BC,
  ],
  [
    'preserves explicit role exclusion',
    'QA Fullstack Engineer',
    fullstackDescription,
    O,
  ],
  [
    'extracts fullstack scope from description',
    'Software Engineer',
    fullstackDescription,
    FS,
  ],
  [
    'prioritizes title over description',
    'Frontend Developer',
    fullstackDescription,
    FE,
  ],
  [
    'does not infer category from tech stack alone',
    'Software Engineer',
    'React, Node.js, TypeScript, PostgreSQL',
    O,
  ],
];

function createDjinniJob(
  title: string,
  description: string,
  category?: string,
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

    ...(category !== undefined ? { category } : {}),
  };
}

function createDouJob(
  title: string,
  description: string,
  searchCategories: string[] = [],
): DouRawJob {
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

    searchCategories,
    searchKeywords: [],
    experienceRanges: [],
  };
}

describe('Category adapter integration', () => {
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

  describe('Djinni shared category policy', () => {
    it.each(sharedCases)('%s', (_name, title, description, expected) => {
      const job = createDjinniJob(title, description);

      expect(djinniNormalizer.normalize(job).category).toBe(expected);
    });
  });

  describe('DOU shared category policy', () => {
    it.each(sharedCases)('%s', (_name, title, description, expected) => {
      const job = createDouJob(title, description);

      expect(douNormalizer.normalize(job).category).toBe(expected);
    });
  });

  describe('Djinni metadata resolution', () => {
    type DjinniCase = [
      name: string,
      title: string,
      description: string,
      metadata: string,
      expected: JobCategory,
    ];

    const cases: DjinniCase[] = [
      [
        'uses normalized metadata fallback',
        'Software Engineer',
        'Knowledge of TypeScript',
        ' Node.JS ',
        BE,
      ],
      [
        'prioritizes fullstack title over backend metadata',
        'Fullstack Developer',
        'Knowledge of React and Node.js',
        'Node.js',
        FS,
      ],
      [
        'prioritizes description over frontend metadata',
        'Software Engineer',
        fullstackDescription,
        'Angular',
        FS,
      ],
      [
        'preserves exclusion over backend metadata',
        'Technical Integrator (Affiliate)',
        'Knowledge of PHP',
        'PHP',
        O,
      ],
      [
        'preserves unknown for unmapped technology category',
        'TypeScript Developer',
        'Knowledge of TypeScript',
        'JavaScript',
        O,
      ],
      [
        'ignores inherited constructor property',
        'Software Engineer',
        'Knowledge of TypeScript',
        'constructor',
        O,
      ],
      [
        'ignores inherited prototype property',
        'Software Engineer',
        'Knowledge of TypeScript',
        '__proto__',
        O,
      ],
    ];

    it.each(cases)('%s', (_name, title, description, metadata, expected) => {
      const job = createDjinniJob(title, description, metadata);

      expect(djinniNormalizer.normalize(job).category).toBe(expected);
    });
  });

  describe('DOU metadata resolution', () => {
    type DouCase = [
      name: string,
      title: string,
      description: string,
      metadata: string[],
      expected: JobCategory,
    ];

    const cases: DouCase[] = [
      [
        'uses single mapped search category',
        'Software Engineer',
        'Knowledge of TypeScript',
        [' Node.js '],
        BE,
      ],
      [
        'deduplicates equivalent category mappings',
        'Software Engineer',
        'Knowledge of server-side development',
        ['Node.js', 'PHP', 'Node.js'],
        BE,
      ],
      [
        'does not infer fullstack from ambiguous metadata',
        'Software Engineer',
        'Knowledge of TypeScript',
        ['Front End', 'Node.js'],
        O,
      ],
      [
        'uses title despite ambiguous search categories',
        'Full Stack Developer',
        'Knowledge of TypeScript',
        ['Front End', 'Node.js'],
        FS,
      ],
      [
        'uses description despite ambiguous metadata',
        'Software Engineer',
        fullstackDescription,
        ['Front End', 'Node.js'],
        FS,
      ],
      [
        'preserves exclusion over blockchain metadata',
        'Blockchain AML / KYC Specialist',
        'Experience with blockchain analytics',
        ['Blockchain'],
        O,
      ],
      [
        'ignores unmapped and inherited metadata keys',
        'Software Engineer',
        'Knowledge of TypeScript',
        ['constructor', '__proto__', 'Unsupported Category', 'Node.js'],
        BE,
      ],
    ];

    it.each(cases)('%s', (_name, title, description, metadata, expected) => {
      const job = createDouJob(title, description, metadata);

      expect(douNormalizer.normalize(job).category).toBe(expected);
    });
  });
});
