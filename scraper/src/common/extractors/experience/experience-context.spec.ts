import { describe, expect, it } from 'vitest';

import { isCompanyExperienceContext } from './experience-context.js';

describe('isCompanyExperienceContext', () => {
  describe('Company experience', () => {
    it.each([
      'Our company has 10 years of experience',

      'Our team has 5 years of experience',

      'We have 15 years of experience',

      'We bring 10 years of experience',

      'Our team has 20 years of combined experience',

      'QATestLab is an international provider of independent testing services with 20+ years of experience',

      'A provider of IT services with 10 years of experience',

      'TechCorp is a software company with 15 years of experience',

      'Наша компанія має 10 років досвіду',

      'Наша команда має 5 років досвіду',

      'Ми маємо 15 років досвіду',

      'Компанія з досвідом роботи понад 10 років',
    ])('recognizes "%s"', (text) => {
      expect(isCompanyExperienceContext(text)).toBe(true);
    });
  });

  describe('Candidate experience', () => {
    it.each([
      '2 years of commercial experience',

      '2 years of experience working in a product company',

      '1 year of experience working in a team',

      'You have 3 years of experience',

      'At least 2 years of professional experience',

      'Experience working with an international team',

      '3 роки комерційного досвіду',

      '2 роки досвіду роботи в компанії',

      '1 рік досвіду роботи в команді',

      'Кандидат має 2 роки досвіду',
    ])('does not reject "%s"', (text) => {
      expect(isCompanyExperienceContext(text)).toBe(false);
    });
  });
});
