import { describe, expect, it } from 'vitest';
import { EnglishLevel } from '../../enums/job.enums.js';
import { EnglishExtractor } from './english-extractor.service.js';

describe('EnglishExtractor', () => {
  const extractor = new EnglishExtractor();

  describe('Required English levels', () => {
    it.each([
      ['English: A2', EnglishLevel.A2],
      ['English: B1', EnglishLevel.B1],
      ['English at least B2', EnglishLevel.B2],
      ['English B1 or higher', EnglishLevel.B1],
      ['Upper-Intermediate English', EnglishLevel.B2],
      ['English: Intermediate', EnglishLevel.B1],
      ['English: B1+', EnglishLevel.B1],
      ['English: B1–B2', EnglishLevel.B1],
      ['English: B2/C1', EnglishLevel.B2],
      ['English: B1 or B2', EnglishLevel.B1],
      ['Англійська мова: B2', EnglishLevel.B2],
      ['Англійська від B1', EnglishLevel.B1],
    ])('extracts "%s"', (text, expected) => {
      expect(extractor.extract(text)).toBe(expected);
    });
  });

  describe('English is not required', () => {
    it.each([
      'English is not required',
      'No English required',
      'Англійська не потрібна',
      'Англійська не обов’язкова',
      'Без знання англійської',
    ])('returns NONE for "%s"', (text) => {
      expect(extractor.extract(text)).toBe(EnglishLevel.NONE);
    });
  });

  describe('Optional English levels', () => {
    it.each([
      'English B2 would be a plus',
      'English C1 preferred',
      'English B2 is optional',
      'Англійська B2 буде перевагою',
      'Бажано англійська B2',
    ])('ignores "%s"', (text) => {
      expect(extractor.extract(text)).toBe(EnglishLevel.UNKNOWN);
    });

    it('preserves required level before optional level', () => {
      expect(extractor.extract('English B1, B2 preferred')).toBe(
        EnglishLevel.B1,
      );
    });

    it('preserves required level before Ukrainian optional level', () => {
      expect(extractor.extract('English B1, бажано B2')).toBe(EnglishLevel.B1);
    });
  });

  describe('Section awareness', () => {
    it('ignores optional sections', () => {
      const description = [
        'Requirements:',
        'English B1',
        'Nice to have:',
        'English B2',
      ].join('\n');

      expect(extractor.extract(description)).toBe(EnglishLevel.B1);
    });

    it('returns unknown for optional English only', () => {
      const description = ['Nice to have:', 'English B2'].join('\n');

      expect(extractor.extract(description)).toBe(EnglishLevel.UNKNOWN);
    });

    it('ignores English courses in benefits', () => {
      const description = [
        'Requirements:',
        'English B1',
        'What we offer:',
        'English C1 language courses',
      ].join('\n');

      expect(extractor.extract(description)).toBe(EnglishLevel.B1);
    });

    it('resumes extraction after optional section', () => {
      const description = [
        'Nice to have:',
        'English C1',
        'Requirements:',
        'English B2',
      ].join('\n');

      expect(extractor.extract(description)).toBe(EnglishLevel.B2);
    });
  });

  describe('Unknown and conflicting requirements', () => {
    it.each([
      '',
      'Experience with React',
      'English is required',
      'Good English communication skills',
      'Working proficiency in English',
      'Vitamin B2',
    ])('returns unknown for "%s"', (text) => {
      expect(extractor.extract(text)).toBe(EnglishLevel.UNKNOWN);
    });

    it('returns unknown for conflicting levels', () => {
      const description = ['English B1', 'English C1'].join('\n');

      expect(extractor.extract(description)).toBe(EnglishLevel.UNKNOWN);
    });

    it('returns unknown for conflicting requirements', () => {
      const description = ['English is not required', 'English B2'].join('\n');

      expect(extractor.extract(description)).toBe(EnglishLevel.UNKNOWN);
    });

    it('accepts repeated matching levels', () => {
      const description = ['English B2', 'Upper-Intermediate English'].join(
        '\n',
      );

      expect(extractor.extract(description)).toBe(EnglishLevel.B2);
    });
  });

  describe('Annotated English level ranges', () => {
    it.each([
      ['English: B2 (Upper-Intermediate) / C1', EnglishLevel.B2],
      ['English: B2 (Upper Intermediate) / C1 (Advanced)', EnglishLevel.B2],
      ['English: B1 (Intermediate) - B2', EnglishLevel.B1],
      [
        'Мови: Англійська мова на рівні B2 (Upper-Intermediate) / C1 для активного ведення переговорів.',
        EnglishLevel.B2,
      ],
    ])('extracts "%s"', (text, expected) => {
      expect(extractor.extract(text)).toBe(expected);
    });

    it.each([
      'English: B2 (Intermediate) / C1',
      'English: B2 (Advanced) / C1',
      'English: B2 (Upper-Intermediate) and C1',
    ])('rejects ambiguous requirement "%s"', (text) => {
      expect(extractor.extract(text)).toBe(EnglishLevel.UNKNOWN);
    });
  });

  describe('Extended section transitions', () => {
    it.each([
      'What makes you a great fit',
      'What makes you a good fit?',
      'What makes you the right fit:',
    ])('resumes extraction after "%s"', (heading) => {
      const description = [
        'About The Company',
        'We offer English courses.',
        heading,
        'At least an upper-intermediate level of English',
      ].join('\n');

      expect(extractor.extract(description)).toBe(EnglishLevel.B2);
    });

    it('extracts required English from MWDN-like description', () => {
      const description = [
        'About The Company',
        'We offer English courses and professional growth opportunities.',
        'About the role',
        'We are looking for a Software Engineer.',
        'What makes you a great fit',
        'Computer science degree or equivalent training',
        'Experience with Java and Node.js',
        'At least an upper-intermediate level of English',
        'Your day-to-day in this position',
        'Develop and maintain software products',
        'Why work with us?',
        'Free English classes',
      ].join('\n');

      expect(extractor.extract(description)).toBe(EnglishLevel.B2);
    });

    it('stops extracting levels after leaving requirements', () => {
      const description = [
        'What makes you a great fit',
        'English B1',
        'Your day-to-day in this position',
        'Review English B2 learning materials',
        'Why work with us?',
        'English C1 language courses',
      ].join('\n');

      expect(extractor.extract(description)).toBe(EnglishLevel.B1);
    });

    it('preserves optional English handling for Arcade Studios', () => {
      const description = [
        'ЩО МИ ОЧІКУЄМО',
        'Практичний досвід програмування.',
        'БУДЕ ПЕРЕВАГОЮ',
        'Англійська від B1 для роботи з технічною документацією та міжнародними партнерами.',
        'ЩО ПРОПОНУЄМО',
        'Роботу над власними ігровими продуктами.',
      ].join('\n');

      expect(extractor.extract(description)).toBe(EnglishLevel.UNKNOWN);
    });

    it('preserves optional English handling for GT Protocol', () => {
      const description = [
        'Required Skills',
        'Knowledge of Python and React',
        'Will Be a Plus',
        'Personal projects',
        'English - B2+',
      ].join('\n');

      expect(extractor.extract(description)).toBe(EnglishLevel.UNKNOWN);
    });
  });
});
