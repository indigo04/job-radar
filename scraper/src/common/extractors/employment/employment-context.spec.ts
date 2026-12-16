import { describe, expect, it } from 'vitest';

import {
  isCandidateExperienceContext,
  isFutureEmploymentContext,
  isNegatedEmploymentContext,
  shouldIgnoreEmploymentContext,
} from './employment-context.js';

describe('isCandidateExperienceContext', () => {
  it.each([
    'Previous internship experience',
    'Prior full-time employment experience',
    'Past internship experience',
    'Relevant internship',
    'Relevant internship experience',
    'Internship experience is a plus',
    'Full-time work experience',
    'Part-time employment experience',
    'Experience from an internship',
    'Experience gained during an internship',
    'Completed an internship',
    'Have completed an internship',
    'Досвід проходження стажування',
    'Досвід стажування',
    'Попереднє стажування',
    'Релевантне стажування',
    'Пройшли стажування',
    'Досвід роботи на повну зайнятість',
    'Public GitHub portfolio, open-source contributions or a relevant internship;',
  ])('recognizes "%s"', (text) => {
    expect(isCandidateExperienceContext(text)).toBe(true);
  });

  it.each([
    '',
    'Full-time position',
    'Part-time role',
    'Paid internship',
    'Software Development Internship',
    'Opportunity to join our internship program',
    'Previous projects',
    'Professional experience with React',
    'Оплачуване стажування',
    'Пропонуємо стажування',
  ])('ignores "%s"', (text) => {
    expect(isCandidateExperienceContext(text)).toBe(false);
  });
});

describe('isFutureEmploymentContext', () => {
  it.each([
    'Opportunity to transition to full-time employment',
    'Possibility of full-time employment',
    'Chance for full-time employment',
    'Potential for part-time employment',
    'Transition to full-time employment',
    'Conversion to full-time employment',
    'Full-time employment after the internship',
    'Employment following an internship',
    'Можливість переходу на повну зайнятість',
    'Працевлаштування після стажування',
    'Можливість подальшого працевлаштування',
  ])('recognizes "%s"', (text) => {
    expect(isFutureEmploymentContext(text)).toBe(true);
  });

  it.each([
    '',
    'Full-time position',
    'Part-time employment',
    'Opportunity to join our internship program',
    'Opportunity to work with React',
    'Paid internship',
    'Оплачуване стажування',
    'Пропонуємо повну зайнятість',
  ])('ignores "%s"', (text) => {
    expect(isFutureEmploymentContext(text)).toBe(false);
  });
});

describe('isNegatedEmploymentContext', () => {
  it.each([
    'This is not a full-time position',
    'This is not a part-time role',
    'This is not an internship',
    'No full-time employment',
    'No part-time positions',
    'Це не стажування',

    // Singular and plural regression tests
    'No part-time position',
    'No full-time roles',
    'No full-time role',
    'No part-time jobs',
    'No part-time job',
  ])('recognizes "%s"', (text) => {
    expect(isNegatedEmploymentContext(text)).toBe(true);
  });

  it.each([
    '',
    'This is a full-time position',
    'This is a part-time role',
    'This is an internship',
    'No previous experience required',
    'Оплачуване стажування',
  ])('ignores "%s"', (text) => {
    expect(isNegatedEmploymentContext(text)).toBe(false);
  });
});

describe('shouldIgnoreEmploymentContext', () => {
  it.each([
    'Relevant internship',
    'Previous internship experience',
    'Opportunity to transition to full-time employment',
    'This is not a full-time position',
    'Досвід проходження стажування',
    'Працевлаштування після стажування',
  ])('ignores "%s"', (text) => {
    expect(shouldIgnoreEmploymentContext(text)).toBe(true);
  });

  it.each([
    'Full-time position',
    'Part-time role',
    'Paid internship',
    'Contract-based position',
    'Opportunity to join our internship program',
    'Повна зайнятість',
    'Оплачуване стажування',
  ])('preserves "%s"', (text) => {
    expect(shouldIgnoreEmploymentContext(text)).toBe(false);
  });
});
