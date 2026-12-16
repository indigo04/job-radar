import 'reflect-metadata';

import type { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AppModule } from '../../app.module.js';

import { DjinniNormalizer } from './djinni.normalizer.js';

import type { DjinniRawJob } from './djinni.schema.js';

type ExperienceCase = [
  name: string,
  metadataMonths: number | undefined,
  description: string,
  expectedYears: number | undefined,
];

describe('Djinni experience resolution integration', () => {
  let app: INestApplicationContext;
  let normalizer: DjinniNormalizer;

  beforeAll(async () => {
    app = await NestFactory.createApplicationContext(AppModule, {
      logger: false,
    });

    normalizer = app.get(DjinniNormalizer);
  });

  afterAll(async () => {
    await app?.close();
  });

  function createJob(
    description: string,
    months: number | undefined,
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

      ...(months !== undefined
        ? {
            experienceRequirements: {
              monthsOfExperience: months,
            },
          }
        : {}),
    };
  }

  const cases: ExperienceCase[] = [
    [
      'prefers a higher description requirement',
      24,
      '5+ years of commercial experience',
      5,
    ],
    [
      'prefers a lower description requirement',
      24,
      '1.5+ years of commercial experience',
      1.5,
    ],
    [
      'preserves explicit zero experience',
      6,
      'No commercial experience required.',
      0,
    ],
    [
      'prefers positive extraction over zero metadata',
      0,
      '2 years of experience',
      2,
    ],
    [
      'preserves zero metadata without extraction',
      0,
      'Knowledge of React and TypeScript',
      0,
    ],
    [
      'falls back to positive metadata',
      18,
      'Knowledge of React and TypeScript',
      1.5,
    ],
    [
      'uses extraction when metadata is missing',
      undefined,
      '2 years of commercial experience',
      2,
    ],
    [
      'uses explicit zero when metadata is missing',
      undefined,
      'No experience required.',
      0,
    ],
    [
      'preserves undefined when both sources are missing',
      undefined,
      'Knowledge of React and TypeScript',
      undefined,
    ],
    [
      'preserves matching requirements',
      24,
      '2 years of commercial experience',
      2,
    ],
    [
      'resolves alternative seniority requirements',
      24,
      [
        'Requirements:',
        'Middle:',
        '3 years of commercial backend development experience.',
        'Senior:',
        '5 years of commercial backend development experience.',
      ].join('\n'),
      3,
    ],
  ];

  it.each(cases)(
    'resolves %s',
    (_name, metadataMonths, description, expectedYears) => {
      const rawJob = createJob(description, metadataMonths);

      const normalized = normalizer.normalize(rawJob);

      expect(normalized.experienceYears).toBe(expectedYears);
    },
  );
});
