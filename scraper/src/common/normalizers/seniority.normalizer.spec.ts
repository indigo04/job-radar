import { describe, expect, it } from 'vitest';

import { Seniority } from '../enums/job.enums.js';

import {
  normalizeSeniority,
  extractSeniorityLevels,
} from './seniority.normalizer.js';

describe('normalizeSeniority', () => {
  it.each([
    ['Junior Developer', Seniority.JUNIOR],
    ['Strong Junior Developer', Seniority.STRONG_JUNIOR],
    ['Junior+ Developer', Seniority.STRONG_JUNIOR],
    ['Middle Developer', Seniority.MIDDLE],
    ['Senior Developer', Seniority.SENIOR],
    ['Tech Lead', Seniority.LEAD],
    ['Intern Developer', Seniority.TRAINEE],
    ['Software Engineer', Seniority.UNKNOWN],
    ['Lead Generation Specialist', Seniority.UNKNOWN],
    ['Junior/Middle Developer', Seniority.MIDDLE],
  ])('normalizes "%s"', (title, expected) => {
    expect(normalizeSeniority(title)).toBe(expected);
  });

  it('recognizes strong junior with Unicode hyphen', () => {
    expect(normalizeSeniority('Strong\u2011Junior Developer')).toBe(
      Seniority.STRONG_JUNIOR,
    );
  });
});

describe('Seniority aliases v2', () => {
  describe('English and Ukrainian aliases', () => {
    it.each([
      ['Strong Jr. Developer', Seniority.STRONG_JUNIOR],
      ['Strong-Jr Developer', Seniority.STRONG_JUNIOR],
      ['Junior Plus Developer', Seniority.STRONG_JUNIOR],
      ['Jr+ Developer', Seniority.STRONG_JUNIOR],
      ['Junior + Developer', Seniority.STRONG_JUNIOR],

      ['TeamLead', Seniority.LEAD],
      ['TechLead', Seniority.LEAD],
      ['Team Lead', Seniority.LEAD],
      ['Tech-Lead', Seniority.LEAD],

      ['Mid Level Developer', Seniority.MIDDLE],
      ['Mid-Level Developer', Seniority.MIDDLE],

      ['Джуніор розробник', Seniority.JUNIOR],
      ['Шукаємо джуніора', Seniority.JUNIOR],

      ['Мідл-розробник', Seniority.MIDDLE],
      ['Міддл розробник', Seniority.MIDDLE],

      ['Сеньйор розробник', Seniority.SENIOR],
      ['Сеніор розробник', Seniority.SENIOR],

      ['Стажер', Seniority.TRAINEE],
      ['Тімлід', Seniority.LEAD],

      ['Стронг джуніор', Seniority.STRONG_JUNIOR],
    ])('normalizes "%s"', (input, expected) => {
      expect(normalizeSeniority(input)).toBe(expected);
    });
  });

  describe('Unicode and word boundaries', () => {
    it.each([
      'ЖJunior',
      'SeniorЖ',
      '_Middle',
      'Mid2',
      'myLead',
      'Джуніор2',
      'Сеньйорський',
      'Lead Generation Specialist',
      'Lead-Generation Manager',
    ])('rejects invalid seniority alias "%s"', (input) => {
      expect(normalizeSeniority(input)).toBe(Seniority.UNKNOWN);
    });
  });
});

describe('extractSeniorityLevels', () => {
  it.each([
    ['Junior / Middle Developer', [Seniority.JUNIOR, Seniority.MIDDLE]],
    [
      'Strong Junior / Low Middle Engineer',
      [Seniority.STRONG_JUNIOR, Seniority.MIDDLE],
    ],
    ['Senior / Middle+ Developer', [Seniority.MIDDLE, Seniority.SENIOR]],
    ['Junior+ / Junior Developer', [Seniority.JUNIOR, Seniority.STRONG_JUNIOR]],
    ['Trainee / Junior Developer', [Seniority.TRAINEE, Seniority.JUNIOR]],
    ['Strong Junior Developer', [Seniority.STRONG_JUNIOR]],
    ['Team Lead and Senior Engineer', [Seniority.SENIOR, Seniority.LEAD]],
    ['Software Engineer', []],
  ])('extracts all mentioned levels from "%s"', (input, expected) => {
    expect(extractSeniorityLevels(input)).toEqual(expected);
  });
});

describe('Medior alias regression', () => {
  it.each([
    ['Medior Developer', [Seniority.MIDDLE]],
    ['medior', [Seniority.MIDDLE]],
    [
      'Junior / Medior / Senior',
      [Seniority.JUNIOR, Seniority.MIDDLE, Seniority.SENIOR],
    ],
    ['Medior2', []],
  ])('recognizes valid Medior alias in "%s"', (input, expected) => {
    expect(extractSeniorityLevels(input)).toEqual(expected);
  });
});
