import 'reflect-metadata';

import type { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AppModule } from '../../app.module.js';

import { EnglishLevel } from '../../common/enums/job.enums.js';

import { DjinniNormalizer } from './djinni.normalizer.js';

import type { DjinniRawJob } from './djinni.schema.js';

type EnglishCase = [
  name: string,
  metadataText: string | undefined,
  description: string,
  expectedLevel: EnglishLevel,
];

describe('Djinni English resolution integration', () => {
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
    englishText: string | undefined,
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

      ...(englishText !== undefined ? { englishText } : {}),
    };
  }

  const cases: EnglishCase[] = [
    [
      'prefers higher extracted English requirement',
      'Англійська - B1',
      'Upper-Intermediate English or higher.',
      EnglishLevel.B2,
    ],
    [
      'prefers lower extracted English requirement',
      'Англійська - B2',
      'English: Intermediate',
      EnglishLevel.B1,
    ],
    [
      'preserves explicit absence from description',
      'Англійська - B2',
      'English is not required.',
      EnglishLevel.NONE,
    ],
    [
      'prefers explicit requirement over metadata absence',
      'Англійська - Немає',
      'English: B1',
      EnglishLevel.B1,
    ],
    [
      'preserves metadata absence without extraction',
      'Англійська - Немає',
      'Knowledge of React and TypeScript',
      EnglishLevel.NONE,
    ],
    [
      'falls back to metadata without explicit description level',
      'Англійська - B2',
      'Fluent written and spoken English',
      EnglishLevel.B2,
    ],
    [
      'uses extraction when metadata is missing',
      undefined,
      'English: B2',
      EnglishLevel.B2,
    ],
    [
      'preserves unknown when both sources are missing',
      undefined,
      'Knowledge of React and TypeScript',
      EnglishLevel.UNKNOWN,
    ],
    [
      'preserves matching requirements',
      'Англійська - B2',
      'Upper-Intermediate English',
      EnglishLevel.B2,
    ],
    [
      'ignores optional English requirements',
      'Англійська - B1',
      [
        'Requirements:',
        'Knowledge of React',
        'Nice to have:',
        'English C1',
      ].join('\n'),
      EnglishLevel.B1,
    ],
    [
      'resolves annotated English ranges',
      'Англійська - B1',
      'English: B2 (Upper-Intermediate) / C1',
      EnglishLevel.B2,
    ],
    [
      'falls back to metadata on conflicting description requirements',
      'Англійська - B1',
      ['English B1', 'English C1'].join('\n'),
      EnglishLevel.B1,
    ],
  ];

  it.each(cases)(
    'resolves %s',
    (_name, metadataText, description, expectedLevel) => {
      const rawJob = createJob(description, metadataText);

      const normalized = normalizer.normalize(rawJob);

      expect(normalized.englishLevel).toBe(expectedLevel);
    },
  );
});
