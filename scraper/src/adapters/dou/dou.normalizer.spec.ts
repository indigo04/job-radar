import { beforeEach, describe, expect, it } from 'vitest';
import { SeniorityExtractor } from '../../common/extractors/seniority/seniority-extractor.service.js';
import {
  Currency,
  EnglishLevel,
  EmploymentType,
  JobCategory,
  JobSource,
  Seniority,
  WorkFormat,
} from '../../common/enums/job.enums.js';
import { ExperienceExtractor } from '../../common/extractors/experience/experience-extractor.service.js';
import { SkillExtractor } from '../../common/skills/skill-extractor.service.js';
import { EnglishExtractor } from '../../common/extractors/english/english-extractor.service.js';
import { DouNormalizer } from './dou.normalizer.js';
import { EmploymentTypeExtractor } from '../../common/extractors/employment/employment-type-extractor.service.js';
import { DOU_RAW_JOB_FIXTURE } from './dou.fixture.js';
import { WorkFormatExtractor } from '../../common/extractors/work-format/work-format-extractor.service.js';

describe('DouNormalizer', () => {
  let normalizer: DouNormalizer;

  beforeEach(() => {
    normalizer = new DouNormalizer(
      new SkillExtractor(),
      new ExperienceExtractor(),
      new SeniorityExtractor(),
      new EnglishExtractor(),
      new EmploymentTypeExtractor(),
      new WorkFormatExtractor(),
    );
  });

  describe('Work format integration', () => {
    describe('Structured metadata conflict resolution', () => {
      it.each([
        ['Київ, віддалено', 'Office-based position', WorkFormat.UNKNOWN],
        ['Львів, гібридний формат', 'Fully remote', WorkFormat.UNKNOWN],
        ['Київ, офіс', 'Fully remote', WorkFormat.UNKNOWN],
        ['Remote', 'Hybrid work', WorkFormat.UNKNOWN],
        ['Дистанційно', 'Office-based position', WorkFormat.UNKNOWN],
      ])(
        'detects conflict between location "%s" and description "%s"',
        (location, description, expected) => {
          const result = normalizer.normalize({
            ...DOU_RAW_JOB_FIXTURE,
            location,
            description,
          });

          expect(result.workFormat).toBe(expected);
        },
      );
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
        ['Віддалена або офісна робота', WorkFormat.REMOTE],
        [
          'Remote work. Weekly office attendance is required.',
          WorkFormat.HYBRID,
        ],
        ['Fully remote with optional office visits', WorkFormat.REMOTE],
        ['Experience working remotely', WorkFormat.UNKNOWN],
        ['Досвід віддаленої або офісної роботи', WorkFormat.UNKNOWN],
        ['Experience with React', WorkFormat.UNKNOWN],
        ['Remote work. Office-based position.', WorkFormat.UNKNOWN],
      ])('extracts work format from "%s"', (description, expected) => {
        const result = normalizer.normalize({
          ...DOU_RAW_JOB_FIXTURE,
          location: undefined,
          description,
        });

        expect(result.workFormat).toBe(expected);
      });
    });

    describe('Geographical location', () => {
      it.each([
        ['Київ', 'Fully remote', WorkFormat.REMOTE],
        ['Львів', 'Hybrid work', WorkFormat.HYBRID],
        ['Київ, Львів', 'Office-based position', WorkFormat.OFFICE],
        ['Київ', 'Experience with React', WorkFormat.UNKNOWN],
        ['Ukraine', 'Experience working remotely', WorkFormat.UNKNOWN],
      ])(
        'handles location "%s" with description "%s"',
        (location, description, expected) => {
          const result = normalizer.normalize({
            ...DOU_RAW_JOB_FIXTURE,
            location,
            description,
          });

          expect(result.workFormat).toBe(expected);
        },
      );
    });

    describe('Title fallback', () => {
      it('extracts work format from title', () => {
        const result = normalizer.normalize({
          ...DOU_RAW_JOB_FIXTURE,
          location: undefined,
          title: 'Frontend Developer (Fully remote)',
          description: 'Experience with React',
        });

        expect(result.workFormat).toBe(WorkFormat.REMOTE);
      });

      it('combines title and description evidence', () => {
        const result = normalizer.normalize({
          ...DOU_RAW_JOB_FIXTURE,
          location: undefined,
          title: 'Frontend Developer (Fully remote)',
          description: 'Weekly office attendance is required.',
        });

        expect(result.workFormat).toBe(WorkFormat.HYBRID);
      });
    });
  });

  it('extracts employment type from description', () => {
    const result = normalizer.normalize({
      ...DOU_RAW_JOB_FIXTURE,
      description: 'Employment type: Full-time',
    });

    expect(result.employmentType).toBe(EmploymentType.FULL_TIME);
  });

  it('extracts employment type from title', () => {
    const result = normalizer.normalize({
      ...DOU_RAW_JOB_FIXTURE,
      title: 'Part-time Frontend Developer',
    });

    expect(result.employmentType).toBe(EmploymentType.PART_TIME);
  });

  it('returns unknown for multiple employment types', () => {
    const result = normalizer.normalize({
      ...DOU_RAW_JOB_FIXTURE,
      description: 'Full-time or part-time position',
    });

    expect(result.employmentType).toBe(EmploymentType.UNKNOWN);
  });

  it('ignores optional English requirements', () => {
    const result = normalizer.normalize({
      ...DOU_RAW_JOB_FIXTURE,
      description: [
        'Requirements:',
        'Experience with React',
        'Nice to have:',
        'English B2',
      ].join('\n'),
    });

    expect(result.englishLevel).toBe(EnglishLevel.UNKNOWN);
  });

  it('extracts the minimum required English level', () => {
    const result = normalizer.normalize({
      ...DOU_RAW_JOB_FIXTURE,
      description: 'English B1–B2',
    });

    expect(result.englishLevel).toBe(EnglishLevel.B1);
  });

  it('extracts seniority from description when title has no level', () => {
    const result = normalizer.normalize({
      ...DOU_RAW_JOB_FIXTURE,
      title: 'Full Stack Engineer',
      description: 'We are looking for a Senior Full Stack Engineer.',
    });

    expect(result.seniority).toBe(Seniority.SENIOR);
  });

  it('prioritizes title seniority over description', () => {
    const result = normalizer.normalize({
      ...DOU_RAW_JOB_FIXTURE,
      title: 'Junior Frontend Developer',
      description: 'Mentorship from a Senior Software Engineer.',
    });

    expect(result.seniority).toBe(Seniority.JUNIOR);
  });

  it('extracts experience from the job description', () => {
    const result = normalizer.normalize({
      ...DOU_RAW_JOB_FIXTURE,
      description: '2+ years of commercial experience',
    });

    expect(result.experienceYears).toBe(2);
  });

  it('recognizes jobs without required experience', () => {
    const result = normalizer.normalize({
      ...DOU_RAW_JOB_FIXTURE,
      description: 'No commercial experience required',
    });

    expect(result.experienceYears).toBe(0);
  });

  it('normalizes complete vacancy', () => {
    const job = normalizer.normalize(DOU_RAW_JOB_FIXTURE);

    expect(job).toMatchObject({
      source: JobSource.DOU,

      externalId: '380563',

      title: 'Junior Frontend Developer',

      company: 'Halyard & Keel',

      category: JobCategory.FRONTEND,

      seniority: Seniority.JUNIOR,

      workFormat: WorkFormat.REMOTE,

      employmentType: EmploymentType.UNKNOWN,

      englishLevel: EnglishLevel.B1,

      salaryMin: 400,

      salaryMax: 800,

      currency: Currency.USD,

      publishedAt: '2026-12-01T12:32:58.000Z',
    });

    expect(job.skills).toEqual(['Next.js', 'Node.js', 'React', 'TypeScript']);
  });

  it('does not invent exact experience requirements', () => {
    const job = normalizer.normalize({
      ...DOU_RAW_JOB_FIXTURE,
      experienceRanges: ['1-3'],
    });

    expect(job.experienceYears).toBeUndefined();
  });

  it('handles missing salary', () => {
    const job = normalizer.normalize({
      ...DOU_RAW_JOB_FIXTURE,
      salaryText: undefined,
    });

    expect(job.salaryMin).toBeUndefined();
    expect(job.salaryMax).toBeUndefined();
    expect(job.currency).toBeUndefined();
  });

  it.each([
    ['Full Stack Developer', ['Node.js'], JobCategory.FULLSTACK],
    ['Solidity Developer', [], JobCategory.BLOCKCHAIN],
    ['Software Engineer', ['Node.js'], JobCategory.BACKEND],
    ['QA Fullstack Engineer', ['Front End'], JobCategory.OTHER],
    ['Software Engineer', ['Front End', 'Node.js'], JobCategory.OTHER],
  ])('normalizes category for "%s"', (title, categories, expected) => {
    const job = normalizer.normalize({
      ...DOU_RAW_JOB_FIXTURE,

      title,

      searchCategories: categories,
    });

    expect(job.category).toBe(expected);
  });
});
