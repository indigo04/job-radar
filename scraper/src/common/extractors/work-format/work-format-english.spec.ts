import { describe, expect, it } from 'vitest';

import { WorkFormat } from '../../enums/job.enums.js';

import { extractEnglishWorkFormats } from './work-format-english.js';

describe('extractEnglishWorkFormats', () => {
  describe('Remote work', () => {
    it.each([
      'Remote',
      'Fully remote',
      'Completely remote',
      'Entirely remote',
      '100% remote',
      '100 % remote',
      'Remote-only',
      'Remote only',
      'Only remote',
      'Remote-first',
      'Remote position',
      'Remote role',
      'Remote job',
      'Remote work',
      'Remote working',
      'Remote employment',
      'Remote opportunity',
      'Remote option',
      'Remote work format',
      'Remote setup',
      'We offer remote work',
      'Working remotely',
      'You can work remotely',
      'Work from home',
      'Working from home',
      'Home-based position',
      'WFH',
      'Work format: Remote',
      'Work mode: Remote',
      'Location: Remote',
    ])('extracts REMOTE from "%s"', (text) => {
      expect(extractEnglishWorkFormats(text)).toEqual([WorkFormat.REMOTE]);
    });
  });

  describe('Hybrid work', () => {
    it.each([
      'Hybrid',
      'Hybrid work',
      'Hybrid working',
      'Hybrid position',
      'Hybrid role',
      'Hybrid job',
      'Hybrid work format',
      'Hybrid setup',
      'Hybrid schedule',
      'Hybrid model',
      'Hybrid work model',
      'Hybrid working model',
      'Hybrid-remote',
      'Work format: Hybrid',
      'Work mode: Hybrid',
      'Location: Hybrid',
    ])('extracts HYBRID from "%s"', (text) => {
      expect(extractEnglishWorkFormats(text)).toEqual([WorkFormat.HYBRID]);
    });
  });

  describe('Office work', () => {
    it.each([
      'Office',
      'On-site',
      'Onsite',
      'On site',
      'In-office',
      'On-site work',
      'Onsite position',
      'On site role',
      'Office-based position',
      'Office-based',
      'Work in the office',
      'Working in our office',
      'Work from the office',
      'Work at the office',
      'In-office work',
      'In-office position',
      'Office only',
      'Office-only',
      'Only office',
      'Only in the office',
      'Fully on-site',
      'Work format: Office',
      'Work mode: On-site',
      'Location: Office',
    ])('extracts OFFICE from "%s"', (text) => {
      expect(extractEnglishWorkFormats(text)).toEqual([WorkFormat.OFFICE]);
    });
  });

  describe('Hybrid schedules', () => {
    it.each([
      '3 days in office, 2 days remote',
      '2 days remote, 3 days in office',
      '3 days in the office and 2 days remotely',
      '2 days from home and 3 days in our office',
      '3 days at the office, 2 days working from home',
      '3 office days and 2 remote days',
      '2 remote days and 3 office days',
      '1 day in office, 4 days remote',
      'Split your time between the office and home',
      'Divide your working time between the office and remote work',
    ])('extracts HYBRID from "%s"', (text) => {
      expect(extractEnglishWorkFormats(text)).toEqual([WorkFormat.HYBRID]);
    });
  });

  describe('Alternative work formats', () => {
    it.each([
      ['Remote or office', [WorkFormat.REMOTE, WorkFormat.OFFICE]],
      ['Remote / office', [WorkFormat.REMOTE, WorkFormat.OFFICE]],
      ['Remote | office', [WorkFormat.REMOTE, WorkFormat.OFFICE]],
      ['Office or remote', [WorkFormat.OFFICE, WorkFormat.REMOTE]],
      ['Remote or hybrid', [WorkFormat.REMOTE, WorkFormat.HYBRID]],
      ['Hybrid or office', [WorkFormat.HYBRID, WorkFormat.OFFICE]],
      ['Remote or on-site', [WorkFormat.REMOTE, WorkFormat.OFFICE]],
      ['Onsite or remote', [WorkFormat.OFFICE, WorkFormat.REMOTE]],
    ])('extracts alternatives from "%s"', (text, expected) => {
      expect(new Set(extractEnglishWorkFormats(text))).toEqual(
        new Set(expected),
      );
    });
  });

  describe('False positives', () => {
    it.each([
      '',
      '   ',
      'Frontend Developer',
      'Full-time position',
      'Part-time position',
      'Flexible working hours',
      'Flexible schedule',
      '40 hours per week',
      'International team',
      'Distributed systems',
      'Distributed team',
      'Remote team',
      'Remote team management',
      'Remote Desktop Protocol',
      'Remote server',
      'Remote repository',
      'Remote access',
      'Remote debugging',
      'Remote monitoring',
      'Microsoft Office',
      'MS Office',
      'Office 365',
      'Back-office development',
      'Front office systems',
      'Hybrid applications',
      'Hybrid architecture',
      'Hybrid cloud',
      'Hybrid infrastructure',
      'Experience working remotely',
      'Previous remote work',
      'Remote work experience',
      'Experience working in an office',
      'Remote work is not available',
      'No remote positions',
      'This is not a remote position',
      'Remote work after probation',
      'Remote work available after onboarding',
      'Possibility of remote work after training',
      'Transition to remote work',
      'Remote work in the future',
    ])('ignores "%s"', (text) => {
      expect(extractEnglishWorkFormats(text)).toEqual([]);
    });
  });

  describe('Normalization and deduplication', () => {
    it.each([
      'FULLY REMOTE',
      'Fully   remote',
      '  Fully remote  ',
      'Remote\u2011only',
      'Remote\u2013only',
    ])('normalizes "%s"', (text) => {
      expect(extractEnglishWorkFormats(text)).toEqual([WorkFormat.REMOTE]);
    });

    it('deduplicates repeated remote formats', () => {
      expect(
        extractEnglishWorkFormats('Fully remote position with remote work'),
      ).toEqual([WorkFormat.REMOTE]);
    });

    it('deduplicates repeated hybrid formats', () => {
      expect(
        extractEnglishWorkFormats('Hybrid work with a hybrid schedule'),
      ).toEqual([WorkFormat.HYBRID]);
    });

    it('does not retain regex state between calls', () => {
      const text = 'Remote or office';

      const expected = [WorkFormat.REMOTE, WorkFormat.OFFICE];

      expect(extractEnglishWorkFormats(text)).toEqual(expected);
      expect(extractEnglishWorkFormats(text)).toEqual(expected);
      expect(extractEnglishWorkFormats(text)).toEqual(expected);
    });
  });

  describe('Regression tests', () => {
    it.each(['Remote opportunity', 'Remote opportunities'])(
      'extracts REMOTE from "%s"',
      (text) => {
        expect(extractEnglishWorkFormats(text)).toEqual([WorkFormat.REMOTE]);
      },
    );

    it.each([
      'Hybrid model',
      'Hybrid model of work',
      'Hybrid model of working',
      'Work format: Hybrid model',
      'Working model: Hybrid model',
    ])('extracts HYBRID from "%s"', (text) => {
      expect(extractEnglishWorkFormats(text)).toEqual([WorkFormat.HYBRID]);
    });

    it.each([
      'Hybrid AI model',
      'Hybrid machine learning model',
      'Experience building hybrid models',
      'Development of hybrid models',
    ])('ignores technical context "%s"', (text) => {
      expect(extractEnglishWorkFormats(text)).toEqual([]);
    });
  });
});
