import 'reflect-metadata';

import type { INestApplicationContext } from '@nestjs/common';

import { NestFactory } from '@nestjs/core';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AppModule } from '../app.module.js';

import { WorkFormat } from '../common/enums/job.enums.js';

import { DjinniNormalizer } from './djinni/djinni.normalizer.js';

import { DouNormalizer } from './dou/dou.normalizer.js';

import type { DjinniRawJob } from './djinni/djinni.schema.js';

import type { DouRawJob } from './dou/dou.schema.js';

const U = WorkFormat.UNKNOWN;
const R = WorkFormat.REMOTE;
const H = WorkFormat.HYBRID;
const O = WorkFormat.OFFICE;

type SharedCase = [
  name: string,
  metadata: string | undefined,
  description: string,
  expected: WorkFormat,
];

const sharedCases: SharedCase[] = [
  [
    'preserves remote metadata without extraction',
    'Тільки віддалено',
    'Knowledge of React and TypeScript',
    R,
  ],
  [
    'preserves hybrid metadata without extraction',
    'Гібридний формат роботи',
    'Knowledge of React and TypeScript',
    H,
  ],
  [
    'preserves office metadata without extraction',
    'Тільки в офісі',
    'Knowledge of React and TypeScript',
    O,
  ],
  ['uses extraction without metadata', undefined, 'Fully remote', R],
  ['preserves agreement', 'Тільки віддалено', 'Fully remote', R],
  [
    'detects remote metadata and office description conflict',
    'Тільки віддалено',
    'Office-based position',
    U,
  ],
  [
    'detects office metadata and remote description conflict',
    'Тільки в офісі',
    'Fully remote',
    U,
  ],
  [
    'detects remote metadata and hybrid description conflict',
    'Тільки віддалено',
    'Hybrid work',
    U,
  ],
  [
    'does not hide internal extraction conflicts',
    'Тільки віддалено',
    'Remote work. Office-based position.',
    U,
  ],
  [
    'combines remote metadata with mandatory attendance',
    'Тільки віддалено',
    'Weekly office attendance is required.',
    H,
  ],
  [
    'preserves remote with optional office attendance',
    'Тільки віддалено',
    'Office attendance is optional.',
    R,
  ],
  [
    'preserves unknown without reliable evidence',
    undefined,
    'Knowledge of React and TypeScript',
    U,
  ],
];

function createDjinniJob(
  description: string,
  workFormatText?: string,
  jobLocationType?: string,
): DjinniRawJob {
  return {
    '@type': 'JobPosting',
    identifier: 123456,
    title: 'Software Developer',
    description,

    url: 'https://djinni.co/jobs/123456-software-developer/',

    hiringOrganization: {
      name: 'Test Company',
    },

    ...(workFormatText !== undefined ? { workFormatText } : {}),

    ...(jobLocationType !== undefined ? { jobLocationType } : {}),
  };
}

function createDouJob(description: string, location?: string): DouRawJob {
  return {
    externalId: '123456',
    title: 'Software Developer',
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

    ...(location !== undefined ? { location } : {}),
  };
}

describe('WorkFormat adapter integration', () => {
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

  describe('Djinni shared resolution policy', () => {
    it.each(sharedCases)('%s', (_name, metadata, description, expected) => {
      const job = createDjinniJob(description, metadata);

      expect(djinniNormalizer.normalize(job).workFormat).toBe(expected);
    });
  });

  describe('DOU shared resolution policy', () => {
    it.each(sharedCases)('%s', (_name, metadata, description, expected) => {
      const job = createDouJob(description, metadata);

      expect(douNormalizer.normalize(job).workFormat).toBe(expected);
    });
  });

  describe('Djinni metadata priority', () => {
    it('uses TELECOMMUTE as remote fallback', () => {
      const job = createDjinniJob(
        'Knowledge of React',
        undefined,
        'TELECOMMUTE',
      );

      expect(djinniNormalizer.normalize(job).workFormat).toBe(R);
    });

    it('prioritizes explicit hybrid metadata over TELECOMMUTE', () => {
      const job = createDjinniJob(
        'Knowledge of React',
        'Гібридний формат роботи',
        'TELECOMMUTE',
      );

      expect(djinniNormalizer.normalize(job).workFormat).toBe(H);
    });

    it('prioritizes explicit office metadata over TELECOMMUTE', () => {
      const job = createDjinniJob(
        'Knowledge of React',
        'Тільки в офісі',
        'TELECOMMUTE',
      );

      expect(djinniNormalizer.normalize(job).workFormat).toBe(O);
    });

    it('does not hide description conflicts behind TELECOMMUTE', () => {
      const job = createDjinniJob(
        'Office-based position',
        undefined,
        'TELECOMMUTE',
      );

      expect(djinniNormalizer.normalize(job).workFormat).toBe(U);
    });
  });
});
