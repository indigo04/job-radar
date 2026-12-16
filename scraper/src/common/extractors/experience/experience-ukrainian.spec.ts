import { describe, expect, it } from 'vitest';

import {
  extractUkrainianExperienceCandidates,
  hasUkrainianNoExperienceRequirement,
} from './experience-ukrainian.js';

describe('extractUkrainianExperienceCandidates', () => {
  describe('Standard experience patterns', () => {
    it.each([
      ['2 роки досвіду', [2]],
      ['1 рік досвіду', [1]],
      ['1,5 року досвіду', [1.5]],
      ['1.5 року досвіду', [1.5]],
      ['2+ роки досвіду', [2]],
      ['Від 2 років досвіду', [2]],
      ['1-3 роки досвіду', [1]],
      ['1–3 роки досвіду', [1]],
      ['6 місяців досвіду', [0.5]],
      ['18 місяців досвіду', [1.5]],
      ['3 місяці досвіду', [0.25]],
      ['6-9 місяців досвіду', [0.5]],
    ])('extracts "%s"', (text, expected) => {
      expect(extractUkrainianExperienceCandidates(text)).toEqual(expected);
    });
  });

  describe('Extended experience patterns', () => {
    it.each([
      ['2 роки комерційного досвіду', [2]],

      ['3 роки професійного досвіду', [3]],

      ['6 місяців практичного досвіду', [0.5]],

      ['2 роки релевантного досвіду', [2]],

      ['2 роки комерційного досвіду роботи з React', [2]],

      ['2 роки роботи з React', [2]],

      ['3 роки комерційної розробки', [3]],

      ['Досвід роботи від 2 років', [2]],

      ['Досвід роботи мінімум 3 роки', [3]],

      ['Досвід роботи щонайменше 2 роки', [2]],

      ['Досвід роботи не менше ніж 2 роки', [2]],

      ['Комерційний досвід: 2 роки', [2]],

      ['Досвід комерційної розробки від 3 років', [3]],

      ['Досвід роботи з React від 2 років', [2]],

      ['Комерційний досвід роботи як Full-Stack Developer від 2-ох років', [2]],

      ['Досвід роботи від 2-х років', [2]],

      ['Досвід роботи від 5-ти років', [5]],
    ])('extracts "%s"', (text, expected) => {
      expect(extractUkrainianExperienceCandidates(text)).toEqual(expected);
    });
  });

  describe('False positives', () => {
    it.each([
      '',
      '2 роки тому',
      'Перегляд зарплати кожні 6 місяців',
      'Проєкт стартував 3 роки тому',
      'До 3 років досвіду',
      'Не більше 2 років досвіду',
      'Не більше ніж 3 роки досвіду',
      'Максимум 2 роки досвіду',
      'Досвід роботи до 3 років',
      'Досвід роботи максимум 2 роки',
    ])('ignores "%s"', (text) => {
      expect(extractUkrainianExperienceCandidates(text)).toEqual([]);
    });
  });

  describe('Multiple requirements', () => {
    it('extracts multiple experience values', () => {
      expect(
        extractUkrainianExperienceCandidates(
          '2 роки досвіду роботи з React та 1 рік досвіду роботи з Node.js',
        ),
      ).toEqual([2, 1]);
    });

    it('removes duplicate values', () => {
      expect(
        extractUkrainianExperienceCandidates(
          '2 роки комерційного досвіду та 2 роки професійного досвіду',
        ),
      ).toEqual([2]);
    });
  });
});

describe('hasUkrainianNoExperienceRequirement', () => {
  it.each([
    'Досвід не потрібен',
    'Досвід роботи не потрібен',
    "Досвід роботи не обов'язковий",
    'Досвід роботи не обов’язковий',
    'Досвід роботи не вимагається',
    'Можна без досвіду',
    'Можна без комерційного досвіду',
    'Розглядаємо кандидатів без професійного досвіду',
    "Досвід роботи не є обов'язковим",
    'Не вимагаємо комерційного досвіду',
    'Не потрібно мати комерційний досвід',
  ])('recognizes "%s"', (text) => {
    expect(hasUkrainianNoExperienceRequirement(text)).toBe(true);
  });

  it.each([
    '',
    'Досвід роботи обов’язковий',
    'Необхідний комерційний досвід',
    'Бажаний досвід роботи',
    'Досвід роботи від 2 років',
  ])('ignores "%s"', (text) => {
    expect(hasUkrainianNoExperienceRequirement(text)).toBe(false);
  });
});
