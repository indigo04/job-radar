import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Logger } from '@nestjs/common';
import { DjinniNormalizer } from './djinni.normalizer.js';
import type { DjinniRawJob } from './djinni.schema.js';
import { ExperienceExtractor } from '../../common/extractors/experience/experience-extractor.service.js';
import { SkillExtractor } from '../../common/skills/skill-extractor.service.js';
import { SeniorityExtractor } from '../../common/extractors/seniority/seniority-extractor.service.js';
import {
  JobSource,
  JobCategory,
  Seniority,
  WorkFormat,
  EnglishLevel,
  EmploymentType,
  Currency,
} from '../../common/enums/job.enums.js';
import { EnglishExtractor } from '../../common/extractors/english/english-extractor.service.js';
import { EmploymentTypeExtractor } from '../../common/extractors/employment/employment-type-extractor.service.js';
import { WorkFormatExtractor } from '../../common/extractors/work-format/work-format-extractor.service.js';

describe('DjinniNormalizer', () => {
  const normalizer = new DjinniNormalizer(
    new SkillExtractor(),
    new ExperienceExtractor(),
    new SeniorityExtractor(),
    new EnglishExtractor(),
    new EmploymentTypeExtractor(),
    new WorkFormatExtractor(),
  );
  const rawJob: DjinniRawJob = {
    '@type': 'JobPosting',
    identifier: 861129,
    title: 'Junior Full Stack Developer',
    description: 'Experience with React, Next.js, Node.js and TypeScript',
    url: 'https://djinni.co/jobs/861129-junior-full-stack-developer/',
    category: 'Fullstack',
    employmentType: 'FULL_TIME',
    jobLocationType: 'TELECOMMUTE',

    hiringOrganization: {
      name: 'TenThousand',
    },

    experienceRequirements: {
      monthsOfExperience: 6,
    },

    baseSalary: {
      currency: 'USD',
      value: {
        minValue: 400,
        maxValue: 800,
        unitText: 'MONTH',
      },
    },

    location: 'Україна',
    englishText: 'Англійська - B2',
    workFormatText: 'Тільки віддалено',
  };

  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'debug').mockImplementation(() => {});

    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});

    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});

    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Work format integration', () => {
    describe('Structured metadata priority', () => {
      it.each([
        ['Тільки віддалено', 'Office-based position', WorkFormat.UNKNOWN],
        ['Тільки офіс', 'Fully remote', WorkFormat.UNKNOWN],
        ['Гібридний формат роботи', 'Fully remote', WorkFormat.UNKNOWN],
        ['Віддалено та офіс', 'Fully remote', WorkFormat.UNKNOWN],
      ])(
        'detects conflict between "%s" and "%s"',
        (workFormatText, description, expected) => {
          const result = normalizer.normalize({
            ...rawJob,
            workFormatText,
            description,
          });

          expect(result.workFormat).toBe(expected);
        },
      );

      it('detects conflict between TELECOMMUTE and description', () => {
        const result = normalizer.normalize({
          ...rawJob,
          workFormatText: undefined,
          jobLocationType: 'TELECOMMUTE',
          description: 'Office-based position',
        });

        expect(result.workFormat).toBe(WorkFormat.UNKNOWN);
      });
    });

    describe('Description fallback', () => {
      it.each([
        ['Fully remote', WorkFormat.REMOTE],
        ['Working remotely', WorkFormat.REMOTE],
        ['Hybrid work', WorkFormat.HYBRID],
        ['Office-based position', WorkFormat.OFFICE],
        ['Повністю віддалено', WorkFormat.REMOTE],
        ['Гібридна робота', WorkFormat.HYBRID],
        ['Робота в офісі', WorkFormat.OFFICE],
        ['Remote work format | Office-based work', WorkFormat.REMOTE],
        [
          'Remote work. Weekly office attendance is required.',
          WorkFormat.HYBRID,
        ],
        ['Fully remote with optional office visits', WorkFormat.REMOTE],
        ['Experience working remotely', WorkFormat.UNKNOWN],
        ['Досвід віддаленої або офісної роботи', WorkFormat.UNKNOWN],
        ['Experience with React and TypeScript', WorkFormat.UNKNOWN],
        ['Remote work. Office-based position.', WorkFormat.UNKNOWN],
      ])('extracts work format from "%s"', (description, expected) => {
        const result = normalizer.normalize({
          ...rawJob,
          workFormatText: undefined,
          jobLocationType: undefined,
          description,
        });

        expect(result.workFormat).toBe(expected);
      });
    });

    describe('Title fallback', () => {
      it('extracts remote work from title', () => {
        const result = normalizer.normalize({
          ...rawJob,
          workFormatText: undefined,
          jobLocationType: undefined,
          title: 'Frontend Developer (Fully remote)',
          description: 'Experience with React',
        });

        expect(result.workFormat).toBe(WorkFormat.REMOTE);
      });

      it('combines title and description evidence', () => {
        const result = normalizer.normalize({
          ...rawJob,
          workFormatText: undefined,
          jobLocationType: undefined,
          title: 'Frontend Developer (Fully remote)',
          description: 'Weekly office attendance is required.',
        });

        expect(result.workFormat).toBe(WorkFormat.HYBRID);
      });
    });

    describe('Unsupported metadata', () => {
      it('falls back when metadata is unrecognized', () => {
        const result = normalizer.normalize({
          ...rawJob,
          workFormatText: 'Flexible working hours',
          jobLocationType: 'UNSUPPORTED_TYPE',
          description: 'Fully remote',
        });

        expect(result.workFormat).toBe(WorkFormat.REMOTE);
      });

      it('returns UNKNOWN without reliable evidence', () => {
        const result = normalizer.normalize({
          ...rawJob,
          workFormatText: 'Flexible working hours',
          jobLocationType: undefined,
          description: 'Experience with TypeScript',
        });

        expect(result.workFormat).toBe(WorkFormat.UNKNOWN);
      });
    });
  });

  it('detects conflicting employment workloads', () => {
    const result = normalizer.normalize({
      ...rawJob,
      employmentType: 'FULL_TIME',
      description: 'Part-time position',
    });

    expect(result.employmentType).toBe(EmploymentType.UNKNOWN);
  });

  it('extracts employment type when metadata is missing', () => {
    const result = normalizer.normalize({
      ...rawJob,
      employmentType: undefined,
      description: 'Employment type: Part-time',
    });

    expect(result.employmentType).toBe(EmploymentType.PART_TIME);
  });

  it('falls back when structured employment type is unknown', () => {
    const result = normalizer.normalize({
      ...rawJob,
      employmentType: 'UNSUPPORTED_TYPE',
      description: 'Paid internship',
    });

    expect(result.employmentType).toBe(EmploymentType.INTERNSHIP);
  });

  it('prioritizes description English level over structured metadata', () => {
    const result = normalizer.normalize({
      ...rawJob,
      englishText: 'Англійська - B1',
      description: 'English B2 required',
    });

    expect(result.englishLevel).toBe(EnglishLevel.B2);
  });

  it('extracts English from description when metadata is missing', () => {
    const result = normalizer.normalize({
      ...rawJob,
      englishText: undefined,
      description: 'English at least B2',
    });

    expect(result.englishLevel).toBe(EnglishLevel.B2);
  });

  it('preserves explicit absence of English requirements', () => {
    const result = normalizer.normalize({
      ...rawJob,
      englishText: 'Англійська - немає',
      description: 'English B2 would be a plus',
    });

    expect(result.englishLevel).toBe(EnglishLevel.NONE);
  });

  it('prioritizes description experience over structured metadata', () => {
    const result = normalizer.normalize({
      ...rawJob,
      experienceRequirements: {
        monthsOfExperience: 12,
      },
      description: '3 years of commercial experience',
    });

    expect(result.experienceYears).toBe(3);
  });

  it('extracts seniority from description when title has no level', () => {
    const result = normalizer.normalize({
      ...rawJob,
      title: 'Backend Developer',
      description: 'We are looking for a Middle Backend Developer.',
    });

    expect(result.seniority).toBe(Seniority.MIDDLE);
  });

  it('does not override explicit seniority from title', () => {
    const result = normalizer.normalize({
      ...rawJob,
      title: 'Junior Full Stack Developer',
      description: 'You will work with Senior Software Engineers.',
    });

    expect(result.seniority).toBe(Seniority.JUNIOR);
  });

  it('extracts experience when structured data is missing', () => {
    const result = normalizer.normalize({
      ...rawJob,
      experienceRequirements: undefined,
      description: '2 years of commercial experience',
    });

    expect(result.experienceYears).toBe(2);
  });

  it('preserves zero months of structured experience', () => {
    const result = normalizer.normalize({
      ...rawJob,
      experienceRequirements: {
        monthsOfExperience: 0,
      },
      description: 'Experience with React',
    });

    expect(result.experienceYears).toBe(0);
  });

  it('should normalize a complete job', () => {
    const result = normalizer.normalize(rawJob);

    expect(result).toMatchObject({
      source: JobSource.DJINNI,
      externalId: '861129',
      title: 'Junior Full Stack Developer',
      company: 'TenThousand',
      category: JobCategory.FULLSTACK,
      seniority: Seniority.JUNIOR,
      workFormat: WorkFormat.REMOTE,
      employmentType: EmploymentType.FULL_TIME,
      englishLevel: EnglishLevel.B2,
      experienceYears: 0.5,
      salaryMin: 400,
      salaryMax: 800,
      currency: Currency.USD,
      location: 'Україна',
    });

    expect(result.skills).toEqual([
      'Next.js',
      'Node.js',
      'React',
      'TypeScript',
    ]);
  });

  it('should convert months of experience to years', () => {
    const result = normalizer.normalize({
      ...rawJob,
      experienceRequirements: {
        monthsOfExperience: 18,
      },
    });

    expect(result.experienceYears).toBe(1.5);
  });

  it('should preserve missing experience', () => {
    const result = normalizer.normalize({
      ...rawJob,
      experienceRequirements: undefined,
    });

    expect(result.experienceYears).toBeUndefined();
  });

  it('should preserve missing salary', () => {
    const result = normalizer.normalize({
      ...rawJob,
      baseSalary: undefined,
    });

    expect(result.salaryMin).toBeUndefined();
    expect(result.salaryMax).toBeUndefined();
    expect(result.currency).toBeUndefined();
  });

  it('should use TELECOMMUTE as a remote fallback', () => {
    const result = normalizer.normalize({
      ...rawJob,
      workFormatText: undefined,
    });

    expect(result.workFormat).toBe(WorkFormat.REMOTE);
  });

  it('should prioritize explicit hybrid work format', () => {
    const result = normalizer.normalize({
      ...rawJob,
      workFormatText: 'Гібридний формат роботи',
    });

    expect(result.workFormat).toBe(WorkFormat.HYBRID);
  });

  it('should distinguish no English from unknown English', () => {
    const noEnglish = normalizer.normalize({
      ...rawJob,
      englishText: 'Англійська - Немає',
    });

    const unknownEnglish = normalizer.normalize({
      ...rawJob,
      englishText: undefined,
    });

    expect(noEnglish.englishLevel).toBe(EnglishLevel.NONE);
    expect(unknownEnglish.englishLevel).toBe(EnglishLevel.UNKNOWN);
  });

  it.each([
    ['Junior Developer', Seniority.JUNIOR],
    ['Strong Junior Developer', Seniority.STRONG_JUNIOR],
    ['Junior+ Developer', Seniority.STRONG_JUNIOR],
    ['Middle Developer', Seniority.MIDDLE],
    ['Senior Developer', Seniority.SENIOR],
    ['Tech Lead', Seniority.LEAD],
    ['Intern Developer', Seniority.TRAINEE],
    ['Software Engineer', Seniority.UNKNOWN],
    ['Lead Generation Specialist', Seniority.UNKNOWN],
    ['Junior / Middle Developer', Seniority.MIDDLE],
  ])('should normalize seniority: %s', (title, expected) => {
    const result = normalizer.normalize({
      ...rawJob,
      title,
    });

    expect(result.seniority).toBe(expected);
  });

  it.each([
    [
      'Backend Engineer (Node.js, AI Applications)',
      'Other',
      JobCategory.BACKEND,
    ],
    ['QA Fullstack', 'Fullstack', JobCategory.OTHER],
    ['Sales Manager (Web3 / Crypto)', 'Blockchain', JobCategory.OTHER],
    ['Solidity Developer', 'Other', JobCategory.BLOCKCHAIN],
    ['Software Engineer', 'Node.js', JobCategory.BACKEND],
    ['React Native Developer', 'React.js', JobCategory.OTHER],
    ['Junior Front-end Developer', 'JavaScript', JobCategory.FRONTEND],
  ])('should normalize category: %s', (title, category, expected) => {
    const result = normalizer.normalize({
      ...rawJob,
      title,
      category,
    });

    expect(result.category).toBe(expected);
  });
});
