import { describe, expect, it } from 'vitest';

import { Seniority } from '../../enums/job.enums.js';
import {
  extractSeniorityRangeLevels,
  findSeniorityRanges,
} from './seniority-range.js';

describe('Seniority Range Resolver', () => {
  const juniorToMiddle = [
    Seniority.JUNIOR,
    Seniority.STRONG_JUNIOR,
    Seniority.MIDDLE,
  ];

  describe('Inclusive ranges', () => {
    it.each([
      ['Junior - Middle', juniorToMiddle],
      ['Junior-Middle', juniorToMiddle],
      ['Junior – Middle', juniorToMiddle],
      ['Junior to Middle', juniorToMiddle],
      ['From Junior to Middle', juniorToMiddle],
      ['Middle - Junior', juniorToMiddle],
      ['Junior - Low Middle', juniorToMiddle],
      ['Від джуніора до мідла', juniorToMiddle],
      ['Trainee - Middle', [Seniority.TRAINEE, ...juniorToMiddle]],
      ['Middle+ - Senior', [Seniority.MIDDLE, Seniority.SENIOR]],
    ])('expands range "%s"', (input, expected) => {
      expect(extractSeniorityRangeLevels(input)).toEqual(expected);
    });
  });

  describe('Alternatives and separate mentions', () => {
    it.each([
      ['Junior / Middle', [Seniority.JUNIOR, Seniority.MIDDLE]],
      ['Junior or Senior', [Seniority.JUNIOR, Seniority.SENIOR]],
      ['Junior або Middle', [Seniority.JUNIOR, Seniority.MIDDLE]],
      ['Junior, Senior', [Seniority.JUNIOR, Seniority.SENIOR]],
      [
        'Junior Developer working with Senior Engineers',
        [Seniority.JUNIOR, Seniority.SENIOR],
      ],
      ['Junior\n-\nMiddle', [Seniority.JUNIOR, Seniority.MIDDLE]],
    ])('does not expand alternatives in "%s"', (input, expected) => {
      expect(extractSeniorityRangeLevels(input)).toEqual(expected);
    });
  });

  describe('Range boundaries', () => {
    it('returns normalized text offsets', () => {
      expect(findSeniorityRanges('Junior to Middle Developer')).toEqual([
        {
          start: 0,
          end: 16,
          levels: juniorToMiddle,
        },
      ]);
    });

    it('does not detect ranges for slash alternatives', () => {
      expect(findSeniorityRanges('Junior / Middle')).toEqual([]);
    });
  });
});
