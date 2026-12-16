import { describe, expect, it } from 'vitest';
import { EnglishLevel } from '../enums/job.enums.js';
import {
  extractEnglishLevels,
  normalizeEnglishLevel,
} from './english.normalizer.js';

describe('EnglishNormalizer', () => {
  describe('normalizeEnglishLevel', () => {
    it.each([
      ['A1', EnglishLevel.A1],
      ['A2', EnglishLevel.A2],
      ['B1', EnglishLevel.B1],
      ['B2', EnglishLevel.B2],
      ['C1', EnglishLevel.C1],
      ['C2', EnglishLevel.C2],

      ['Beginner', EnglishLevel.A1],
      ['Elementary', EnglishLevel.A2],
      ['Pre-Intermediate', EnglishLevel.A2],
      ['Intermediate', EnglishLevel.B1],
      ['Upper-Intermediate', EnglishLevel.B2],
      ['Advanced', EnglishLevel.C1],
      ['Proficient', EnglishLevel.C2],

      ['Upper Intermediate', EnglishLevel.B2],
      ['Pre Intermediate', EnglishLevel.A2],
      ['Upper\u2011Intermediate', EnglishLevel.B2],

      ['B1+', EnglishLevel.B1],
      ['Англійська - B2', EnglishLevel.B2],
    ])('normalizes "%s"', (text, expected) => {
      expect(normalizeEnglishLevel(text)).toBe(expected);
    });

    it.each(['', 'English required', 'B1 or B2', 'Working proficiency'])(
      'returns unknown for "%s"',
      (text) => {
        expect(normalizeEnglishLevel(text)).toBe(EnglishLevel.UNKNOWN);
      },
    );
  });

  describe('extractEnglishLevels', () => {
    it('extracts multiple levels', () => {
      expect(extractEnglishLevels('English B1 or B2')).toEqual([
        EnglishLevel.B1,
        EnglishLevel.B2,
      ]);
    });

    it('deduplicates equivalent levels', () => {
      expect(extractEnglishLevels('B2 Upper-Intermediate')).toEqual([
        EnglishLevel.B2,
      ]);
    });

    it('does not extract intermediate from upper-intermediate', () => {
      expect(extractEnglishLevels('Upper-Intermediate')).toEqual([
        EnglishLevel.B2,
      ]);
    });

    it('returns an empty array for unknown text', () => {
      expect(extractEnglishLevels('Good communication skills')).toEqual([]);
    });
  });
});
