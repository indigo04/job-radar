import { describe, expect, it } from 'vitest';

import {
  isLimitedRemoteSchedule,
  normalizeCurrentWorkFormatFragment,
} from './work-format-arrangements.js';

describe('Work format arrangements', () => {
  describe('Limited remote schedules', () => {
    it.each([
      'Work from home a few days per month',

      'Opportunity to work remotely 1 day per week',

      'Work remotely 2 days per week',

      'Work from home up to 3 days per week',

      'Option to work remotely 1 day per month',

      'Working from home a couple of days per month.',
    ])('recognizes "%s"', (text) => {
      expect(isLimitedRemoteSchedule(text)).toBe(true);
    });

    it.each([
      '',

      'Fully remote',

      'Work remotely',

      'Work remotely at least 1 day per week',

      'Work remotely 5 days per week',

      'Experience working remotely 2 days per week',

      'Work remotely 1 day per week after probation',

      '3 days in the office / 2 days remotely',
    ])('rejects "%s"', (text) => {
      expect(isLimitedRemoteSchedule(text)).toBe(false);
    });
  });

  describe('Current work format', () => {
    it.each([
      [
        'Формат роботи: офіс, після випробувального терміну — гібридний',
        'Формат роботи: офіс',
      ],
      [
        'Роботу в київському офісі з можливістю переходу на гібридний формат після випробувального терміну.',
        'Роботу в київському офісі',
      ],
      [
        'Водночас клієнт має офіс у Києві, тому за бажанням і наявності можливості можна розглянути гібридний формат роботи.',
        'Водночас клієнт має офіс у Києві',
      ],
      ['За бажанням можна розглянути гібридний формат роботи.', ''],
      ['Fully remote', 'Fully remote'],
    ])('normalizes "%s"', (input, expected) => {
      expect(normalizeCurrentWorkFormatFragment(input)).toBe(expected);
    });
  });
});
