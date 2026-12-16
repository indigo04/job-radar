import 'reflect-metadata';

import type { INestApplicationContext } from '@nestjs/common';

import { NestFactory } from '@nestjs/core';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AppModule } from '../../app.module.js';

import {
  JobSource,
  JobCategory,
  Seniority,
  WorkFormat,
  EmploymentType,
  EnglishLevel,
  Currency,
} from '../../common/enums/job.enums.js';

import { SkillExtractor } from '../../common/skills/skill-extractor.service.js';

import { ExperienceExtractor } from '../../common/extractors/experience/experience-extractor.service.js';

import { SeniorityExtractor } from '../../common/extractors/seniority/seniority-extractor.service.js';

import { EnglishExtractor } from '../../common/extractors/english/english-extractor.service.js';

import { EmploymentTypeExtractor } from '../../common/extractors/employment/employment-type-extractor.service.js';

import { WorkFormatExtractor } from '../../common/extractors/work-format/work-format-extractor.service.js';

import { normalizedJobSchema } from '../../common/schemas/normalized-job.schema.js';

import { JobicoNormalizer } from './jobico.normalizer.js';

import type { JobicoRawJob } from './jobico.schema.js';

const baseJob: JobicoRawJob = {
  externalId: '6a4f352acd3be655269a1560',

  title: 'Software Engineer',

  company: 'Test Company',

  url: 'https://jobico.io/jobs/software-engineer?utm_source=job-feed&utm_medium=aggregator',

  description: 'Knowledge of TypeScript.',

  publishedAt: '2026-12-05T12:00:39.521Z',
};

const fullstackDescription = [
  'Responsibilities:',
  'Develop backend services',
  'Build frontend interfaces',
].join('\n');

describe('JobicoNormalizer', () => {
  let app: INestApplicationContext;

  let normalizer: JobicoNormalizer;

  beforeAll(async () => {
    app = await NestFactory.createApplicationContext(AppModule, {
      logger: false,
    });

    normalizer = new JobicoNormalizer(
      app.get(SkillExtractor),
      app.get(ExperienceExtractor),
      app.get(SeniorityExtractor),
      app.get(EnglishExtractor),
      app.get(EmploymentTypeExtractor),
      app.get(WorkFormatExtractor),
    );
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('Base normalization', () => {
    it('preserves source fields and produces a valid NormalizedJob', () => {
      const result = normalizer.normalize(baseJob);

      expect(result).toMatchObject({
        source: JobSource.JOBICO,

        externalId: baseJob.externalId,

        title: baseJob.title,

        company: baseJob.company,

        description: baseJob.description,

        url: baseJob.url,

        publishedAt: baseJob.publishedAt,

        category: JobCategory.OTHER,

        seniority: Seniority.UNKNOWN,

        workFormat: WorkFormat.UNKNOWN,

        employmentType: EmploymentType.UNKNOWN,

        englishLevel: EnglishLevel.UNKNOWN,
      });

      expect(result.companyLogo).toBeUndefined();
      expect(result.location).toBeUndefined();
      expect(result.experienceYears).toBeUndefined();
      expect(result.salaryMin).toBeUndefined();
      expect(result.salaryMax).toBeUndefined();
      expect(result.currency).toBeUndefined();

      expect(normalizedJobSchema.safeParse(result).success).toBe(true);
    });
  });

  describe('Category normalization', () => {
    it.each([
      ['Junior Frontend Developer', baseJob.description, JobCategory.FRONTEND],
      ['Node.js Backend Developer', baseJob.description, JobCategory.BACKEND],
      ['Full Stack Developer', baseJob.description, JobCategory.FULLSTACK],
      ['Solidity Developer', baseJob.description, JobCategory.BLOCKCHAIN],
      ['QA Fullstack Engineer', fullstackDescription, JobCategory.OTHER],
      ['Software Engineer', fullstackDescription, JobCategory.FULLSTACK],
      [
        'Software Engineer',
        'React, Node.js, TypeScript, PostgreSQL',
        JobCategory.OTHER,
      ],
    ] as const)(
      'normalizes category for "%s"',
      (title, description, expected) => {
        const result = normalizer.normalize({
          ...baseJob,
          title,
          description,
        });

        expect(result.category).toBe(expected);
      },
    );
  });

  describe('Work format resolution', () => {
    it.each([
      ['remote', baseJob.description, WorkFormat.REMOTE],
      ['hybrid', baseJob.description, WorkFormat.HYBRID],
      ['office', baseJob.description, WorkFormat.OFFICE],
      ['future-work-format', 'Fully remote position.', WorkFormat.REMOTE],
      [undefined, 'Fully remote position.', WorkFormat.REMOTE],
      ['office', 'Fully remote position.', WorkFormat.UNKNOWN],
      [' REMOTE ', baseJob.description, WorkFormat.REMOTE],
    ] as const)(
      'resolves work format metadata "%s"',
      (locationTypeText, description, expected) => {
        const result = normalizer.normalize({
          ...baseJob,
          locationTypeText,
          description,
        });

        expect(result.workFormat).toBe(expected);
      },
    );
  });

  describe('Employment type resolution', () => {
    it.each([
      ['full-time', baseJob.description, EmploymentType.FULL_TIME],
      ['part-time', baseJob.description, EmploymentType.PART_TIME],
      ['contract', baseJob.description, EmploymentType.CONTRACT],
      ['internship', baseJob.description, EmploymentType.INTERNSHIP],
      ['full-time', 'Paid internship.', EmploymentType.INTERNSHIP],
      ['full-time', 'Long-term B2B cooperation.', EmploymentType.CONTRACT],
      ['full-time', 'Part-time position.', EmploymentType.UNKNOWN],
      ['full-time', 'Full-time or part-time.', EmploymentType.FULL_TIME],
      ['future-employment-type', 'Paid internship.', EmploymentType.INTERNSHIP],
    ] as const)(
      'resolves employment metadata "%s"',
      (employmentTypeText, description, expected) => {
        const result = normalizer.normalize({
          ...baseJob,
          employmentTypeText,
          description,
        });

        expect(result.employmentType).toBe(expected);
      },
    );
  });

  describe('Location normalization', () => {
    it.each([
      ['Київ', 'Ukraine', 'Київ, Ukraine'],

      ['Львів', undefined, 'Львів'],

      [undefined, 'Ukraine', 'Ukraine'],

      [undefined, undefined, undefined],

      ['Singapore', 'singapore', 'Singapore'],

      ['  Warsaw  ', '  Poland  ', 'Warsaw, Poland'],
    ] as const)(
      'normalizes city=%s and country=%s',
      (city, country, expected) => {
        const result = normalizer.normalize({
          ...baseJob,
          city,
          country,
        });

        expect(result.location).toBe(expected);
      },
    );
  });

  describe('Salary normalization', () => {
    it.each([
      ['1300-1500 USD', 1300, 1500, Currency.USD],
      ['40000-100000 UAH', 40000, 100000, Currency.UAH],
      ['2300-2500 EUR', 2300, 2500, Currency.EUR],
      ['800-800 USD', 800, 800, Currency.USD],
      [undefined, undefined, undefined, undefined],
      ['5000-3000 USD', undefined, undefined, undefined],
    ] as const)(
      'normalizes salary "%s"',
      (salaryText, expectedMin, expectedMax, expectedCurrency) => {
        const result = normalizer.normalize({
          ...baseJob,
          salaryText,
        });

        expect(result.salaryMin).toBe(expectedMin);

        expect(result.salaryMax).toBe(expectedMax);

        expect(result.currency).toBe(expectedCurrency);
      },
    );
  });

  describe('Shared extractors', () => {
    it('extracts seniority from title', () => {
      const result = normalizer.normalize({
        ...baseJob,
        title: 'Junior Frontend Developer',
      });

      expect(result.seniority).toBe(Seniority.JUNIOR);
    });

    it('extracts experience requirements', () => {
      const result = normalizer.normalize({
        ...baseJob,
        description: '2+ years of experience.',
      });

      expect(result.experienceYears).toBe(2);
    });

    it('extracts English requirements', () => {
      const result = normalizer.normalize({
        ...baseJob,
        description: 'English level: B2.',
      });

      expect(result.englishLevel).toBe(EnglishLevel.B2);
    });

    it('extracts skills from title and description', () => {
      const result = normalizer.normalize({
        ...baseJob,
        title: 'React Developer',
        description: 'Knowledge of TypeScript and Node.js.',
      });

      expect(result.skills).toEqual(
        expect.arrayContaining(['React', 'TypeScript', 'Node.js']),
      );
    });
  });

  it.each([
    ['hybrid', WorkFormat.HYBRID],

    ['remote', WorkFormat.UNKNOWN],

    ['office', WorkFormat.UNKNOWN],

    [undefined, WorkFormat.UNKNOWN],
  ] as const)(
    'resolves limited remote days with metadata "%s"',
    (locationTypeText, expected) => {
      const result = normalizer.normalize({
        ...baseJob,
        locationTypeText,
        description: 'Opportunity to work remotely 1 day per week.',
      });

      expect(result.workFormat).toBe(expected);
    },
  );

  it.each([
    ['hybrid', 'Remote/hybrid work options', WorkFormat.REMOTE],
    [
      'hybrid',
      'Flexible working location (Remote/Office/Mixed)',
      WorkFormat.REMOTE,
    ],
    ['hybrid', 'Option to work in the office or remotely', WorkFormat.UNKNOWN],
  ] as const)(
    'resolves alternative arrangements with metadata "%s"',
    (locationTypeText, description, expected) => {
      const result = normalizer.normalize({
        ...baseJob,
        locationTypeText,
        description,
      });

      expect(result.workFormat).toBe(expected);
    },
  );
});
