import { describe, expect, it } from 'vitest';

import { EmploymentType } from '../../enums/job.enums.js';

import { extractEnglishEmploymentCandidates } from './employment-english.js';

describe('extractEnglishEmploymentCandidates', () => {
  describe('Full-time employment', () => {
    it.each([
      'Full-time',
      'Full time',
      'Fulltime',
      'FULL-TIME',
      'Full-time position',
      'This is a full-time role',
      'We offer full-time employment',
      'Employment type: Full-time',
      'Full\u2011time employment',
      'Frontend Developer (Full-time)',
    ])('recognizes "%s"', (text) => {
      expect(extractEnglishEmploymentCandidates(text)).toEqual([
        EmploymentType.FULL_TIME,
      ]);
    });
  });

  describe('Part-time employment', () => {
    it.each([
      'Part-time',
      'Part time',
      'Parttime',
      'PART-TIME',
      'Part-time position',
      'This is a part-time role',
      'We offer part-time employment',
      'Employment type: Part-time',
      'Part\u2011time employment',
      'Part-time React Developer',
    ])('recognizes "%s"', (text) => {
      expect(extractEnglishEmploymentCandidates(text)).toEqual([
        EmploymentType.PART_TIME,
      ]);
    });
  });

  describe('Contract employment', () => {
    it.each([
      'Contract-based',
      'Contract based position',
      'Contract position',
      'Contract positions',
      'Contract role',
      'Contract employment',
      'Contract job',
      'Contract work',
      'Fixed-term contract',
      'Fixed term contracts',
      'Employment type: Contract',
      'Job type: Contract',
    ])('recognizes "%s"', (text) => {
      expect(extractEnglishEmploymentCandidates(text)).toEqual([
        EmploymentType.CONTRACT,
      ]);
    });
  });

  describe('Internship', () => {
    it.each([
      'Internship',
      'INTERNSHIP',
      'Paid internship',
      'Unpaid internship',
      'Internship program',
      'Software Development Internship',
      'Opportunity to join our internship program',
      'We offer internships',
    ])('recognizes "%s"', (text) => {
      expect(extractEnglishEmploymentCandidates(text)).toEqual([
        EmploymentType.INTERNSHIP,
      ]);
    });
  });

  describe('Multiple candidates', () => {
    it.each([
      [
        'Full-time or part-time position',
        [EmploymentType.FULL_TIME, EmploymentType.PART_TIME],
      ],
      [
        'Full-time / Part-time',
        [EmploymentType.FULL_TIME, EmploymentType.PART_TIME],
      ],
      [
        'Full-time contract-based position',
        [EmploymentType.FULL_TIME, EmploymentType.CONTRACT],
      ],
      [
        'Part-time contract role',
        [EmploymentType.PART_TIME, EmploymentType.CONTRACT],
      ],
      [
        'Full-time internship',
        [EmploymentType.FULL_TIME, EmploymentType.INTERNSHIP],
      ],
      [
        'Part-time internship',
        [EmploymentType.PART_TIME, EmploymentType.INTERNSHIP],
      ],
    ])('recognizes multiple types in "%s"', (text, expected) => {
      expect(extractEnglishEmploymentCandidates(text)).toEqual(expected);
    });
  });

  describe('Deduplication', () => {
    it.each([
      ['Full-time position. Full-time employment.', EmploymentType.FULL_TIME],
      ['Part-time role. Part-time position.', EmploymentType.PART_TIME],
      ['Contract-based role. Fixed-term contract.', EmploymentType.CONTRACT],
      ['Paid internship. Internship program.', EmploymentType.INTERNSHIP],
    ])('deduplicates "%s"', (text, expected) => {
      expect(extractEnglishEmploymentCandidates(text)).toEqual([expected]);
    });
  });

  describe('Unrecognized employment types', () => {
    it.each([
      '',
      'Remote position',
      'Hybrid work',
      'Office-based position',
      'Flexible working hours',
      '20 hours per week',
      '40 hours per week',
      'Junior Developer',
      'Trainee Developer',
      'Software Engineering Intern',
      'Experience with smart contracts',
      'Experience with contract testing',
      'Smart contract developer',
      'B2B cooperation',
      'Permanent position',
      'Temporary position',
      'Freelance developer',
      'Full-stack developer',
      'Повна зайнятість',
      'Неповна зайнятість',
      'Оплачуване стажування',
    ])('ignores "%s"', (text) => {
      expect(extractEnglishEmploymentCandidates(text)).toEqual([]);
    });
  });

  describe('Context-independent extraction', () => {
    it.each([
      ['Previous internship experience', EmploymentType.INTERNSHIP],
      ['Relevant internship', EmploymentType.INTERNSHIP],
      ['This is not a full-time position', EmploymentType.FULL_TIME],
      [
        'Opportunity to transition to full-time employment',
        EmploymentType.FULL_TIME,
      ],
      ['No part-time positions', EmploymentType.PART_TIME],
    ])('extracts a candidate from "%s"', (text, expected) => {
      expect(extractEnglishEmploymentCandidates(text)).toEqual([expected]);
    });
  });
});
