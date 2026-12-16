import { describe, expect, it } from 'vitest';

import { hasExplicitHybridSchedule } from './work-format-hybrid-schedule.js';

describe('Explicit hybrid schedules', () => {
  describe('Paired office and remote days', () => {
    it.each([
      '3 дні в офісі / 2 дні віддалено',

      '4 дні в офісі, 1 день віддалено',

      '2 дні віддалено та 3 дні в офісі',

      '1 день дистанційно / 4 дні у офісі',

      '3 days in the office / 2 days remotely',

      '2 days remotely and 3 days in the office',

      '4 days in the office, 1 day from home',

      '1 day from home + 4 days at the office',
    ])('recognizes "%s"', (text) => {
      expect(hasExplicitHybridSchedule(text)).toBe(true);
    });
  });

  describe('Jobico regression cases', () => {
    it.each([
      'Гібридний формат (3 офіс/2 віддалено)',

      'Гібридний формат роботи (2 віддалено/3 офіс)',

      'Бронювання 100%, повна зайнятість, гібридний формат (3 офіс/2 віддалено).',

      'Гібридний формат: офіс у Києві (9:00–18:00) з можливістю часткової віддаленої роботи.',

      'Гібридний формат роботи: офіс з можливістю часткової дистанційної роботи',
    ])('recognizes "%s"', (text) => {
      expect(hasExplicitHybridSchedule(text)).toBe(true);
    });
  });

  describe('False positive protection', () => {
    it.each([
      '',

      'Remote or office',

      'Remote work. Office-based position.',

      '3 office days',

      '2 days remotely',

      'Work from home a few days per month',

      'Opportunity to work remotely 1 day per week',

      '3 days in the office or 2 days remotely',

      '3 дні в офісі або 2 дні віддалено',

      '0 днів в офісі / 5 днів віддалено',

      'Experience working 3 days in the office / 2 days remotely',

      'Гібридний формат (3 офіс/2 віддалено) після випробувального терміну',

      'Fully remote, гібридний формат (3 офіс/2 віддалено)',

      'Remote Desktop or Microsoft Office',
    ])('rejects "%s"', (text) => {
      expect(hasExplicitHybridSchedule(text)).toBe(false);
    });
  });
});
