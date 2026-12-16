import { describe, expect, it } from 'vitest';

import { normalizeExtendedWorkFormatChoice } from './work-format-extended-alternatives.js';

describe('Extended work format alternatives', () => {
  describe('Explicit choices', () => {
    it.each([
      ['Remote або гібридна робота, на вибір', 'Remote or Hybrid'],
      ['Формат роботи - віддалено або гібрид (на вибір)', 'Remote or Hybrid'],
      ['Option to work in the office or remotely', 'Office or Remote'],
      ['Remote/hybrid work options', 'Remote or Hybrid'],
      ['Формат роботи: remote / hybrid / office', 'Remote or Hybrid or Office'],
      ['Flexible remote or hybrid work within Europe', 'Remote or Hybrid'],
      [
        'Flexible working location (Remote/Office/Mixed)',
        'Remote or Office or Hybrid',
      ],
      ['Формат — ремоут з України або робота з офісу', 'Remote or Office'],
      ['Формат роботи — віддалено або в офісі в Тернополі', 'Remote or Office'],
      [
        'Можливість працювати віддалено, у гібридному форматі або з нашого офісу в Києві',
        'Remote or Hybrid or Office',
      ],
      ['офісний / гібридний формат', 'Office or Hybrid'],
      ['2) Remote або гібридна робота, на вибір.', 'Remote or Hybrid'],
      ['Remote or office', 'Remote or Office'],
    ])('normalizes "%s"', (input, expected) => {
      expect(normalizeExtendedWorkFormatChoice(input)).toBe(expected);
    });
  });

  describe('False positive protection', () => {
    it.each([
      '',
      'Remote',
      'Remote or remote',
      'Remote Desktop or Microsoft Office',
      'Experience working remotely or in an office',
      'Remote or hybrid after probation',
      'Remote or hybrid only after onboarding',
      '3 дні в офісі / 2 дні віддалено',
      'Remote or Mixed',
      'Remote or',
      'Remote // office',
      'Remote or React',
      'Remote work. Office-based position.',
    ])('rejects "%s"', (input) => {
      expect(normalizeExtendedWorkFormatChoice(input)).toBeUndefined();
    });
  });
});
