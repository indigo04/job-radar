import { describe, expect, it } from 'vitest';

import { Seniority } from '../../enums/job.enums.js';
import { extractTitleSeniorityLevels } from './seniority-title.js';

describe('extractTitleSeniorityLevels', () => {
  describe('Valid vacancy titles', () => {
    it.each([
      ['Junior Frontend Developer', [Seniority.JUNIOR]],
      ['Strong Junior Full-Stack Developer', [Seniority.STRONG_JUNIOR]],
      ['Middle Backend Engineer', [Seniority.MIDDLE]],
      ['Senior Software Engineer', [Seniority.SENIOR]],
      ['Lead Blockchain Engineer', [Seniority.LEAD]],
      ['Staff Software Engineer', [Seniority.LEAD]],
      ['Principal Engineer', [Seniority.LEAD]],
      ['Head of Engineering', [Seniority.LEAD]],
      ['Tech Lead', [Seniority.LEAD]],
      ['CTO', [Seniority.LEAD]],
      ['Frontend Developer (Junior)', [Seniority.JUNIOR]],
      ['Software Engineer - Mid Level', [Seniority.MIDDLE]],
      ['Мідл-розробник', [Seniority.MIDDLE]],
      ['Junior QA', [Seniority.JUNIOR]],
      ['Intern Full Stack Engineer', [Seniority.TRAINEE]],
    ])('extracts levels from "%s"', (title, expected) => {
      expect(extractTitleSeniorityLevels(title)).toEqual(expected);
    });
  });

  describe('Unrelated seniority context', () => {
    it.each([
      '',
      'Software Engineer',
      'Developer reporting to Tech Lead',
      'Developer working with Senior Engineers',
      'Developer collaborating with Middle Developers',
      'Developer supported by Senior Engineers',
      'Developer mentored by a Senior Developer',
      'Developer in a Senior engineering team',
      'Developer with mentorship from a Senior Engineer',
      'Developer with a team of Senior Engineers',
      'Developer (Senior mentorship)',
      'Розробник під менторством Senior Developer',
      'Розробник у команді Middle Engineers',
      'Developer coaching Junior Developers',
      'Developer under the guidance of a Tech Lead',
      'Developer supervised by a Senior Engineer',
    ])('ignores unrelated level in "%s"', (title) => {
      expect(extractTitleSeniorityLevels(title)).toEqual([]);
    });
  });

  describe('Non-seniority terminology', () => {
    it.each([
      'Developer for Middle East market',
      'Middle Eastern Market Specialist',
      'Middle Office Developer',
      'Mid-Market Account Manager',
      'Mid-Term Project Developer',
      'Lead Generation Specialist',
      'Lead Gen Manager',
      'Lead Acquisition Specialist',
      'Lead Qualification Specialist',
      'Lead Scoring Analyst',
      'Staff Augmentation Specialist',
      'Head Office Developer',
      'Head Hunter',
      'Principal Component Analysis Specialist',
      'Senior Citizen Support Specialist',
    ])('ignores non-seniority phrase "%s"', (title) => {
      expect(extractTitleSeniorityLevels(title)).toEqual([]);
    });
  });

  describe('Valid levels with unrelated context', () => {
    it.each([
      ['Junior Developer with Senior mentorship', [Seniority.JUNIOR]],
      ['Junior Developer reporting to Tech Lead', [Seniority.JUNIOR]],
      [
        'Strong Junior Developer working with Senior Engineers',
        [Seniority.STRONG_JUNIOR],
      ],
      ['Middle Engineer supported by Senior Developers', [Seniority.MIDDLE]],
      ['Senior Engineer mentoring Junior Developers', [Seniority.SENIOR]],
      ['Junior Developer for Middle East market', [Seniority.JUNIOR]],
      ['Middle Lead Generation Specialist', [Seniority.MIDDLE]],
      ['Senior Staff Augmentation Specialist', [Seniority.SENIOR]],
      ['Senior Principal Component Analysis Engineer', [Seniority.SENIOR]],
      ['Джуніор розробник під керівництвом тімліда', [Seniority.JUNIOR]],
      ['Мідл розробник у команді Senior Engineers', [Seniority.MIDDLE]],
      ['Junior Developer (Senior mentorship)', [Seniority.JUNIOR]],
    ])('preserves actual vacancy level in "%s"', (title, expected) => {
      expect(extractTitleSeniorityLevels(title)).toEqual(expected);
    });
  });

  describe('Multiple seniority levels', () => {
    it.each([
      ['Junior / Middle Developer', [Seniority.JUNIOR, Seniority.MIDDLE]],
      [
        'Strong Junior - Middle TypeScript Developer',
        [Seniority.STRONG_JUNIOR, Seniority.MIDDLE],
      ],
      [
        'Strong Junior / Low Middle Full-Stack Engineer',
        [Seniority.STRONG_JUNIOR, Seniority.MIDDLE],
      ],
      [
        'Middle / Senior Backend Developer',
        [Seniority.MIDDLE, Seniority.SENIOR],
      ],
      [
        'Senior / Middle+ Affiliate Manager',
        [Seniority.MIDDLE, Seniority.SENIOR],
      ],
      ['Developer (Junior / Middle)', [Seniority.JUNIOR, Seniority.MIDDLE]],
      [
        'Trainee / Junior Frontend Developer',
        [Seniority.TRAINEE, Seniority.JUNIOR],
      ],
      [
        'Junior / Middle Developer working with Senior Engineers',
        [Seniority.JUNIOR, Seniority.MIDDLE],
      ],
      [
        'Junior / Middle Developer reporting to Tech Lead',
        [Seniority.JUNIOR, Seniority.MIDDLE],
      ],
      ['Junior / Junior Developer', [Seniority.JUNIOR]],
    ])('preserves multiple levels in "%s"', (title, expected) => {
      expect(extractTitleSeniorityLevels(title)).toEqual(expected);
    });
  });

  describe('Inclusive seniority ranges', () => {
    it.each([
      [
        'Junior - Middle Developer',
        [Seniority.JUNIOR, Seniority.STRONG_JUNIOR, Seniority.MIDDLE],
      ],
      [
        'Junior to Middle Developer',
        [Seniority.JUNIOR, Seniority.STRONG_JUNIOR, Seniority.MIDDLE],
      ],
      [
        'Developer (Junior - Senior)',
        [
          Seniority.JUNIOR,
          Seniority.STRONG_JUNIOR,
          Seniority.MIDDLE,
          Seniority.SENIOR,
        ],
      ],
      ['Junior / Senior Developer', [Seniority.JUNIOR, Seniority.SENIOR]],
      [
        'Junior - Middle Developer reporting to Tech Lead',
        [Seniority.JUNIOR, Seniority.STRONG_JUNIOR, Seniority.MIDDLE],
      ],
      ['Junior Developer to work with Senior Engineers', [Seniority.JUNIOR]],
    ])('extracts range from title "%s"', (title, expected) => {
      expect(extractTitleSeniorityLevels(title)).toEqual(expected);
    });
  });
});
