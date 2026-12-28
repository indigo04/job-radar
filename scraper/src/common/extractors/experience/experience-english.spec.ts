import { describe, expect, it } from 'vitest';

import {
  extractEnglishExperienceCandidates,
  hasEnglishNoExperienceRequirement,
} from './experience-english.js';

describe('extractEnglishExperienceCandidates', () => {
  describe('Standard experience patterns', () => {
    it.each([
      ['2 years of experience', [2]],
      ['2+ years of experience', [2]],
      ['Bring 5+ years of software engineering experience', [5]],
      ['At least 5 years of backend or systems engineering experience', [5]],
      ['At least 2 years of experience', [2]],
      ['1-3 years of experience', [1]],
      ['6-9 months of experience', [0.5]],
      ['18 months of experience', [1.5]],
      ['3 months of experience', [0.25]],
      ['1.5 years of experience', [1.5]],
      ['1,5 years of experience', [1.5]],
      ['2 yrs of experience', [2]],
      ['1 year experience', [1]],
      ['6–9 months of experience', [0.5]],
    ])('extracts "%s"', (text, expected) => {
      expect(extractEnglishExperienceCandidates(text)).toEqual(expected);
    });
  });

  describe('Extended experience patterns', () => {
    it.each([
      ['2+ years of commercial backend experience', [2]],
      ['At least 6-9 months of hands-on industry experience', [0.5]],
      ['1+ year of commercial, freelance or pet-project experience', [1]],
      ['2 years of commercial frontend experience', [2]],
      ['3 years of professional software development experience', [3]],
      ['2 years of production experience', [2]],
      ['2 years of experience with React', [2]],
      ['2 years working with React', [2]],
      ['3 years developing web applications', [3]],
      ['3 years in software development', [3]],
      ['2 years in backend development', [2]],
      ['1 year in blockchain development', [1]],
    ])('extracts "%s"', (text, expected) => {
      expect(extractEnglishExperienceCandidates(text)).toEqual(expected);
    });
  });

  describe('False positives', () => {
    it.each([
      '',
      '2 years ago',
      '2 years of paid vacation',
      'Salary review every 6 months',
      'The project started 3 years ago',
      'Up to 3 years of experience',
      'At most 2 years of experience',
      'No more than 3 years of experience',
      'Maximum of 2 years of experience',
    ])('ignores "%s"', (text) => {
      expect(extractEnglishExperienceCandidates(text)).toEqual([]);
    });
  });

  describe('Multiple requirements', () => {
    it('extracts multiple experience values', () => {
      expect(
        extractEnglishExperienceCandidates(
          '2 years of experience with React and 1 year of experience with Node.js',
        ),
      ).toEqual([2, 1]);
    });

    it('removes duplicate values', () => {
      expect(
        extractEnglishExperienceCandidates(
          '2 years of commercial experience and 2 years of professional experience',
        ),
      ).toEqual([2]);
    });
  });
});

describe('hasEnglishNoExperienceRequirement', () => {
  it.each([
    'No experience required',
    'No commercial experience required',
    'No prior experience is required',
    'Experience is not required',
    'No experience necessary',
    'No professional experience needed',
    "No commercial experience yet? That's fine.",
    'No experience yet? No problem.',
    'No experience yet? That is fine.',
  ])('recognizes "%s"', (text) => {
    expect(hasEnglishNoExperienceRequirement(text)).toBe(true);
  });

  it.each([
    '',
    'Experience required',
    'No experience with React',
    'Previous experience is preferred',
    'No experience with Docker is a problem',
  ])('ignores "%s"', (text) => {
    expect(hasEnglishNoExperienceRequirement(text)).toBe(false);
  });

  describe('Multiple no-experience qualifiers', () => {
    it.each([
      'No previous professional experience required.',
      'No prior commercial experience required.',
      'No previous commercial experience is required.',
      'No prior professional work experience required.',
      'No previous professional experience necessary.',
      'No prior commercial experience is necessary.',
      'No previous professional experience needed.',
      'No prior commercial experience is needed.',
      "No previous commercial experience yet? That's fine.",
      'No prior professional experience yet? No problem.',
    ])('recognizes "%s"', (text) => {
      expect(hasEnglishNoExperienceRequirement(text)).toBe(true);
    });

    it.each([
      'Previous professional experience required.',
      'Prior commercial experience is necessary.',
      'Previous professional experience is preferred.',
      'No previous professional experience with React.',
      'No prior commercial experience is a problem.',
      'No previous professional experience is sufficient.',
    ])('ignores "%s"', (text) => {
      expect(hasEnglishNoExperienceRequirement(text)).toBe(false);
    });
  });
});

describe('Extended domain and technology experience', () => {
  const cases: [string, number[]][] = [
    [
      '5+ years in front-end or fullstack development, including 2+ years with Vue.js',
      [5, 2],
    ],
    ['5+ years of frontend development', [5]],
    ['2+ years with Vue.js', [2]],
    ['1+ years with Node.js development', [1]],
    ['1+ years of frontend or fullstack team leadership', [1]],
    ['6 months with React', [0.5]],
    ['5+ years in frontend or backend development', [5]],
    ['1+ years of full-stack engineering', [1]],
  ];

  it.each(cases)(
    'extracts experience candidates from "%s"',
    (input, expected) => {
      const candidates = extractEnglishExperienceCandidates(input);

      expect([...candidates].sort((a, b) => a - b)).toEqual(
        [...expected].sort((a, b) => a - b),
      );
    },
  );
});
