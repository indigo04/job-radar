import { describe, expect, it } from 'vitest';

import { Seniority } from '../../enums/job.enums.js';
import { extractDescriptionSeniorityCandidates } from './seniority-description.js';

describe('extractDescriptionSeniorityCandidates', () => {
  describe('Hiring and candidate statements', () => {
    it.each([
      ['We are looking for a Junior Developer.', Seniority.JUNIOR],
      ["We're hiring a Strong Junior Developer.", Seniority.STRONG_JUNIOR],
      ['We are seeking a Middle Engineer.', Seniority.MIDDLE],
      ['We need a Senior Developer.', Seniority.SENIOR],
      ['We seek a Lead Software Engineer.', Seniority.LEAD],
      ['Join us as a Junior Developer.', Seniority.JUNIOR],
      ['Our ideal candidate is a Middle Engineer.', Seniority.MIDDLE],
      ['The successful candidate must be a Senior Engineer.', Seniority.SENIOR],
      ['You must be a Junior QA.', Seniority.JUNIOR],
      ['We expect you to be a Middle Developer.', Seniority.MIDDLE],
      ['Шукаємо мідл-розробника.', Seniority.MIDDLE],
      ['Ми запрошуємо джуніор розробника.', Seniority.JUNIOR],
      ['Нам потрібен Senior інженер.', Seniority.SENIOR],
      [
        'Ідеальний кандидат — Strong Junior розробник.',
        Seniority.STRONG_JUNIOR,
      ],
      ['Ви маєте бути Middle розробником.', Seniority.MIDDLE],
    ])('extracts candidate level from "%s"', (input, expected) => {
      expect(extractDescriptionSeniorityCandidates(input)).toEqual([
        [expected],
      ]);
    });
  });

  describe('Unrelated and negative statements', () => {
    it.each([
      '',
      'Our team consists of Senior Engineers.',
      'You will work with Middle Developers.',
      'Mentorship from Senior Engineers.',
      'Report directly to the Tech Lead.',
      'We are not hiring Senior Developers.',
      'We are looking for someone to mentor Junior Developers.',
      'We are looking for a Developer with Senior mentorship.',
      'We are looking for a Developer with previous experience as a Senior Engineer.',
      'We are looking for a Developer to become a Middle Engineer.',
      'Previously worked as a Senior Engineer.',
      'We are looking for a Developer, not a Senior Engineer.',
    ])('rejects unrelated seniority in "%s"', (input) => {
      expect(extractDescriptionSeniorityCandidates(input)).toEqual([]);
    });
  });

  describe('Candidate context isolation', () => {
    it.each([
      [
        'We are looking for a Junior Developer to work with Senior Engineers.',
        Seniority.JUNIOR,
      ],
      [
        'We are hiring a Junior Developer who will report to our Tech Lead.',
        Seniority.JUNIOR,
      ],
      [
        'We are seeking a Middle Engineer with Senior mentorship.',
        Seniority.MIDDLE,
      ],
      [
        'We need a Junior Developer for a team of Senior Engineers.',
        Seniority.JUNIOR,
      ],
      [
        'We are looking for a Senior Developer mentoring Junior Developers.',
        Seniority.SENIOR,
      ],
      [
        'We are looking for a Junior Developer, not a Senior Engineer.',
        Seniority.JUNIOR,
      ],
      ['We are looking for a Strong Jr. Developer.', Seniority.STRONG_JUNIOR],
      ['We are looking for a Junior Node.js Developer.', Seniority.JUNIOR],
      [
        'Шукаємо Junior розробника, який буде працювати з Senior Engineers.',
        Seniority.JUNIOR,
      ],
      ['Потрібен мідл-розробник під керівництвом тімліда.', Seniority.MIDDLE],
    ])('isolates candidate level in "%s"', (input, expected) => {
      expect(extractDescriptionSeniorityCandidates(input)).toEqual([
        [expected],
      ]);
    });
  });

  describe('Explicit seniority fields', () => {
    it.each([
      ['Seniority: Junior', Seniority.JUNIOR],
      ['Seniority level: Strong Junior', Seniority.STRONG_JUNIOR],
      ['Experience level: Middle', Seniority.MIDDLE],
      ['Job level: Senior', Seniority.SENIOR],
      ['Required seniority: Junior+', Seniority.STRONG_JUNIOR],
      ['Рівень позиції: Мідл', Seniority.MIDDLE],
      ['Рівень кандидата: Джуніор', Seniority.JUNIOR],
      ['Рівень: Senior', Seniority.SENIOR],
    ])('extracts explicit field "%s"', (input, expected) => {
      expect(extractDescriptionSeniorityCandidates(input)).toEqual([
        [expected],
      ]);
    });
  });

  describe('Description sections', () => {
    it.each([
      [
        [
          'Our team:',
          'We are looking for Senior Developers.',
          'Requirements:',
          'Seniority: Junior',
        ].join('\n'),
        [[Seniority.JUNIOR]],
      ],
      [['Benefits:', 'We are hiring Senior Developers.'].join('\n'), []],
      [
        [
          'Responsibilities:',
          'We need a Senior Developer.',
          'About the role:',
          'We are looking for a Junior Developer.',
        ].join('\n'),
        [[Seniority.JUNIOR]],
      ],
      [
        [
          'Наша команда:',
          'Шукаємо Senior розробника.',
          'Вимоги:',
          'Рівень: Junior',
        ].join('\n'),
        [[Seniority.JUNIOR]],
      ],
      [
        [
          'Requirements:',
          '- We are looking for a Middle Developer.',
          'We offer:',
          'Mentorship from Senior Engineers.',
        ].join('\n'),
        [[Seniority.MIDDLE]],
      ],
      ['Requirements: Seniority: Strong Junior', [[Seniority.STRONG_JUNIOR]]],
    ])('respects description sections in "%s"', (input, expected) => {
      expect(extractDescriptionSeniorityCandidates(input)).toEqual(expected);
    });
  });

  describe('Independent seniority candidates', () => {
    it.each([
      [
        'We are looking for a Junior / Middle Developer.',
        [[Seniority.JUNIOR, Seniority.MIDDLE]],
      ],
      [
        'Seniority: Strong Junior / Low Middle',
        [[Seniority.STRONG_JUNIOR, Seniority.MIDDLE]],
      ],
      [
        ['We are looking for a Junior Developer.', 'Seniority: Senior'].join(
          '\n',
        ),
        [[Seniority.JUNIOR], [Seniority.SENIOR]],
      ],
      [
        ['We are looking for a Junior Developer.', 'Seniority: Junior'].join(
          '\n',
        ),
        [[Seniority.JUNIOR]],
      ],
      [
        [
          'Seniority: Junior / Middle',
          'We are looking for a Middle Developer.',
        ].join('\n'),
        [[Seniority.JUNIOR, Seniority.MIDDLE], [Seniority.MIDDLE]],
      ],
    ])('preserves independent candidates in "%s"', (input, expected) => {
      expect(extractDescriptionSeniorityCandidates(input)).toEqual(expected);
    });
  });

  describe('Seniority ranges and context markers', () => {
    const juniorToMiddle = [
      Seniority.JUNIOR,
      Seniority.STRONG_JUNIOR,
      Seniority.MIDDLE,
    ];

    it.each([
      ['We are looking for a Junior to Middle Developer.', [juniorToMiddle]],
      ['We are hiring a Junior - Middle Engineer.', [juniorToMiddle]],
      ['Seniority: From Junior to Middle', [juniorToMiddle]],
      ['Рівень: від джуніора до мідла', [juniorToMiddle]],
      [
        'We are looking for a Junior to Middle Developer to work with Senior Engineers.',
        [juniorToMiddle],
      ],
      [
        'We are looking for a Junior or Senior Developer.',
        [[Seniority.JUNIOR, Seniority.SENIOR]],
      ],
    ])('extracts description range from "%s"', (description, expected) => {
      expect(extractDescriptionSeniorityCandidates(description)).toEqual(
        expected,
      );
    });
  });

  describe('Real vacancy regression cases', () => {
    it.each([
      [
        'We are open to hire all skill levels [junior/medior/senior], and optionally looking for somebody with strong DevOps skills.',
        [[Seniority.JUNIOR, Seniority.MIDDLE, Seniority.SENIOR]],
      ],
      [
        "We're open to hiring all seniority levels [Junior, Strong Junior, Middle].",
        [[Seniority.JUNIOR, Seniority.STRONG_JUNIOR, Seniority.MIDDLE]],
      ],
      [
        'Книжкова платформа Storinky шукає в свою команду trainee/junior (або вище) Front-end developer',
        [[Seniority.TRAINEE, Seniority.JUNIOR]],
      ],
      ['Компанія Example шукає Middle розробника.', [[Seniority.MIDDLE]]],
    ])('extracts real hiring statement "%s"', (input, expected) => {
      expect(extractDescriptionSeniorityCandidates(input)).toEqual(expected);
    });

    it.each([
      'Across the company, our compensation ranges from junior to senior-level contributors.',

      'We are not open to hire all skill levels [junior/medior/senior].',

      'Our competitor is hiring Senior Developers.',

      'We are open to hire all skill levels [junior/senior mentorship].',

      [
        'Our team:',
        'We are open to hire all skill levels [junior/medior/senior].',
      ].join('\n'),
    ])('rejects unrelated or invalid statement "%s"', (input) => {
      expect(extractDescriptionSeniorityCandidates(input)).toEqual([]);
    });
  });
});
