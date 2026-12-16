import { describe, expect, it } from 'vitest';
import { EmploymentType } from '../../enums/job.enums.js';
import { EmploymentTypeExtractor } from './employment-type-extractor.service.js';

describe('EmploymentTypeExtractor', () => {
  const extractor = new EmploymentTypeExtractor();

  describe('Title extraction', () => {
    it.each([
      ['Frontend Developer (Full-time)', EmploymentType.FULL_TIME],
      ['Part-time React Developer', EmploymentType.PART_TIME],
      ['Backend Developer - Contract-based', EmploymentType.CONTRACT],
      ['Software Development Internship', EmploymentType.INTERNSHIP],
      ['Frontend Developer — повна зайнятість', EmploymentType.FULL_TIME],
      ['React Developer — часткова зайнятість', EmploymentType.PART_TIME],
    ])('extracts "%s"', (title, expected) => {
      expect(extractor.extract(title, '')).toBe(expected);
    });
  });

  describe('Ukrainian word boundaries', () => {
    it.each([
      ['Повна зайнятість', EmploymentType.FULL_TIME],
      ['Неповна зайнятість', EmploymentType.PART_TIME],
      ['Повний робочий день', EmploymentType.FULL_TIME],
      ['Неповний робочий день', EmploymentType.PART_TIME],
      ['Пропонуємо неповну зайнятість', EmploymentType.PART_TIME],
      ['Графік роботи: неповний робочий день', EmploymentType.PART_TIME],
      ['Повна або неповна зайнятість', EmploymentType.UNKNOWN],
      ['Повна зайнятість або неповна зайнятість', EmploymentType.UNKNOWN],
    ])('handles "%s"', (description, expected) => {
      expect(extractor.extract('Software Developer', description)).toBe(
        expected,
      );
    });
  });

  describe('EmploymentTypeExtractor v2', () => {
    const extractor = new EmploymentTypeExtractor();

    describe('Candidate experience context', () => {
      it.each([
        'Relevant internship',
        'Previous internship experience',
        'Public GitHub portfolio, open-source contributions or a relevant internship;',
        'Full-time work experience',
        'Part-time employment experience',
        'Experience gained during an internship',
        'Досвід проходження стажування',
        'Попереднє стажування',
        'Релевантне стажування',
        'Досвід роботи на повну зайнятість',
      ])('ignores "%s"', (description) => {
        expect(extractor.extract('Software Developer', description)).toBe(
          EmploymentType.UNKNOWN,
        );
      });
    });

    describe('Valid employment statements', () => {
      it.each([
        [
          'Opportunity to join our internship program',
          EmploymentType.INTERNSHIP,
        ],
        ['We offer internships', EmploymentType.INTERNSHIP],
        ['We offer full-time employment', EmploymentType.FULL_TIME],
        ['We offer part-time employment', EmploymentType.PART_TIME],
        ['Fixed-term contract', EmploymentType.CONTRACT],
        ['Пропонуємо повну зайнятість', EmploymentType.FULL_TIME],
        ['На умовах неповної зайнятості', EmploymentType.PART_TIME],
        ['Пропонуємо контрактну роботу', EmploymentType.CONTRACT],
        ['Запрошуємо на стажування', EmploymentType.INTERNSHIP],
        ['Строковий трудовий договір', EmploymentType.CONTRACT],
      ])('extracts "%s"', (description, expected) => {
        expect(extractor.extract('Software Developer', description)).toBe(
          expected,
        );
      });
    });

    describe('Employment type priority', () => {
      it.each([
        ['Full-time internship', EmploymentType.INTERNSHIP],
        ['Part-time internship', EmploymentType.INTERNSHIP],
        ['Full-time contract-based position', EmploymentType.CONTRACT],
        ['Part-time contract role', EmploymentType.CONTRACT],
        ['Internship or contract position', EmploymentType.UNKNOWN],
        ['Стажування з повною зайнятістю', EmploymentType.INTERNSHIP],
        ['Контрактна робота з повною зайнятістю', EmploymentType.CONTRACT],
        ['Full-time or part-time', EmploymentType.UNKNOWN],
        ['Повна або часткова зайнятість', EmploymentType.UNKNOWN],
        ['Повний або неповний робочий день', EmploymentType.UNKNOWN],
      ])('resolves "%s"', (description, expected) => {
        expect(extractor.extract('Software Developer', description)).toBe(
          expected,
        );
      });
    });

    describe('Mixed contexts', () => {
      it.each([
        [
          'Paid internship with an opportunity to transition to full-time employment.',
          EmploymentType.INTERNSHIP,
        ],
        [
          'Paid internship with a possibility of full-time employment.',
          EmploymentType.INTERNSHIP,
        ],
        ['Not full-time, but part-time.', EmploymentType.PART_TIME],
        ['Not part-time, but full-time.', EmploymentType.FULL_TIME],
        [
          'This is not an internship, but a full-time position.',
          EmploymentType.FULL_TIME,
        ],
        [
          'Оплачуване стажування з можливістю переходу на повну зайнятість.',
          EmploymentType.INTERNSHIP,
        ],
      ])('handles "%s"', (description, expected) => {
        expect(extractor.extract('Software Developer', description)).toBe(
          expected,
        );
      });
    });

    describe('Description sections', () => {
      it('ignores candidate experience in requirements', () => {
        const description = `
        Requirements:
        Public GitHub portfolio, open-source contributions or a relevant internship.
        Basic knowledge of React.
      `;

        expect(extractor.extract('Junior Developer', description)).toBe(
          EmploymentType.UNKNOWN,
        );
      });

      it('extracts employment from offer section', () => {
        const description = `
        Requirements:
        Previous internship experience.

        What we offer:
        Full-time employment.
      `;

        expect(extractor.extract('Junior Developer', description)).toBe(
          EmploymentType.FULL_TIME,
        );
      });

      it('ignores company information', () => {
        const description = `
        About us:
        Our company provides internships.

        What we offer:
        Full-time position.
      `;

        expect(extractor.extract('Software Developer', description)).toBe(
          EmploymentType.FULL_TIME,
        );
      });

      it('ignores optional requirements', () => {
        const description = `
        Nice to have:
        Internship experience.

        What we offer:
        Part-time position.
      `;

        expect(extractor.extract('Software Developer', description)).toBe(
          EmploymentType.PART_TIME,
        );
      });

      it('ignores responsibilities', () => {
        const description = `
        Responsibilities:
        Manage internship programs.

        What we offer:
        Full-time position.
      `;

        expect(extractor.extract('Software Developer', description)).toBe(
          EmploymentType.FULL_TIME,
        );
      });

      it('accepts explicit employment type in requirements', () => {
        const description = `
        Requirements:
        Employment type: Full-time.
      `;

        expect(extractor.extract('Software Developer', description)).toBe(
          EmploymentType.FULL_TIME,
        );
      });

      it('handles Ukrainian sections', () => {
        const description = `
        Вимоги:
        Досвід проходження стажування.

        Ми пропонуємо:
        Неповна зайнятість.
      `;

        expect(extractor.extract('Software Developer', description)).toBe(
          EmploymentType.PART_TIME,
        );
      });

      it('returns unknown for conflicting offers', () => {
        const description = `
        What we offer:
        Full-time position.
        Part-time position.
      `;

        expect(extractor.extract('Software Developer', description)).toBe(
          EmploymentType.UNKNOWN,
        );
      });
    });
  });

  describe('Description extraction', () => {
    it.each([
      ['Full-time position', EmploymentType.FULL_TIME],
      ['Employment type: Full time', EmploymentType.FULL_TIME],
      ['This is a part-time role', EmploymentType.PART_TIME],
      ['Contract-based position', EmploymentType.CONTRACT],
      ['Paid internship', EmploymentType.INTERNSHIP],
      ['Повна зайнятість', EmploymentType.FULL_TIME],
      ['Неповна зайнятість', EmploymentType.PART_TIME],
      ['Повний робочий день', EmploymentType.FULL_TIME],
      ['Контрактна зайнятість', EmploymentType.CONTRACT],
      ['Оплачуване стажування', EmploymentType.INTERNSHIP],
      ['Full\u2011time employment', EmploymentType.FULL_TIME],
      ['Full-time', EmploymentType.FULL_TIME],
    ])('extracts "%s"', (description, expected) => {
      expect(extractor.extract('Software Developer', description)).toBe(
        expected,
      );
    });
  });

  describe('False positives', () => {
    it.each([
      '',
      'Remote position',
      'Flexible working hours',
      '20 hours per week',
      '40 hours per week',
      'Previous internship experience is a plus',
      'Prior full-time employment experience',
      'Experience with smart contracts',
      'Experience with contract testing',
      'Opportunity to transition to full-time employment',
      'Junior Developer',
      'Співпраця через ФОП',
      'This is not a full-time position',
    ])('ignores "%s"', (description) => {
      expect(extractor.extract('Software Developer', description)).toBe(
        EmploymentType.UNKNOWN,
      );
    });
  });

  describe('Priority and conflicts', () => {
    it('prioritizes title over description', () => {
      expect(
        extractor.extract(
          'Frontend Developer (Part-time)',
          'Full-time position',
        ),
      ).toBe(EmploymentType.PART_TIME);
    });

    it('returns unknown for multiple employment types', () => {
      expect(
        extractor.extract(
          'Frontend Developer',
          'Full-time or part-time position',
        ),
      ).toBe(EmploymentType.UNKNOWN);
    });

    it('returns unknown for ambiguous titles', () => {
      expect(extractor.extract('Developer (Full-time / Part-time)', '')).toBe(
        EmploymentType.UNKNOWN,
      );
    });

    it('accepts repeated matching types', () => {
      const description = [
        'Full-time position',
        'Employment type: Full-time',
      ].join('\n');

      expect(extractor.extract('Software Developer', description)).toBe(
        EmploymentType.FULL_TIME,
      );
    });

    it('ignores previous internship experience', () => {
      const description = [
        'Previous internship experience is a plus.',
        'Employment type: Full-time.',
      ].join('\n');

      expect(extractor.extract('Junior Developer', description)).toBe(
        EmploymentType.FULL_TIME,
      );
    });
  });

  describe('Employment metadata audit regressions', () => {
    const extractor = new EmploymentTypeExtractor();

    it.each([
      'We offer a variety of full-time jobs, training programs and internships.',
      'Our company provides a wide range of full-time positions, training programs and internships.',
    ])('ignores general employment catalog "%s"', (description) => {
      expect(extractor.extract('', description)).toBe(EmploymentType.UNKNOWN);
    });

    it('ignores general employment catalog in 4K-Soft-like description', () => {
      const description = [
        'A potential invitation to potential minds!',
        'We offer a variety of full-time jobs, training programs and internships.',
        'We are looking for a Strong Junior FullStack Web Developer.',
        'What we expect from you:',
        '2+ years of commercial experience:',
        'Node.js',
        'React',
        'PostgreSQL',
        'We offer:',
        'Competitive level of remuneration',
        'Modern comfortable office or remote work',
        'Convenient work schedule, paid vacation and sick leaves',
      ].join('\n');

      expect(
        extractor.extract('Strong Junior FullStack Developer', description),
      ).toBe(EmploymentType.UNKNOWN);
    });

    it('preserves explicit employment after company catalog', () => {
      const description = [
        'We offer a variety of full-time jobs, training programs and internships.',
        'This is a full-time position.',
      ].join('\n');

      expect(extractor.extract('', description)).toBe(EmploymentType.FULL_TIME);
    });

    it('extracts FULL_TIME from Adamant-like description', () => {
      const description = [
        'Що пропонуємо:',
        '$800-1100 залежно від досвіду.',
        'Повну зайнятість і повністю віддалений формат роботи.',
        'Наставника з команди розробки.',
        'Що для нас важливо:',
        'Від 6 місяців комерційного досвіду розробки або практичного досвіду стажування з роботою над реальним продуктом.',
        'Практичне володіння React та TypeScript.',
      ].join('\n');

      expect(extractor.extract('Junior+ Developer', description)).toBe(
        EmploymentType.FULL_TIME,
      );
    });

    it('does not treat previous internship as employment offer', () => {
      const description = [
        'Що для нас важливо:',
        'Від 6 місяців практичного досвіду стажування.',
      ].join('\n');

      expect(extractor.extract('', description)).toBe(EmploymentType.UNKNOWN);
    });

    it('resumes extraction after optional requirements', () => {
      const description = [
        'Буде перевагою:',
        'Знання Docker',
        'Що пропонуємо:',
        'Повну зайнятість.',
      ].join('\n');

      expect(extractor.extract('', description)).toBe(EmploymentType.FULL_TIME);
    });

    it('preserves actual internship offers', () => {
      expect(extractor.extract('', 'We offer a paid internship.')).toBe(
        EmploymentType.INTERNSHIP,
      );
    });
  });

  describe('Remaining employment extraction regressions', () => {
    const extractor = new EmploymentTypeExtractor();

    describe('Intern role recognition', () => {
      it.each([
        'Intern Full Stack Engineer (React + Node)',
        'Intern Frontend Developer',
        'Intern Software Engineer',
      ])('extracts INTERNSHIP from title "%s"', (title) => {
        expect(extractor.extract(title, '')).toBe(EmploymentType.INTERNSHIP);
      });
    });

    describe('Explicit employment statements', () => {
      it.each([
        [
          'We are looking for a motivated Intern Full Stack Engineer to contribute to product development while learning from experienced engineers.',
          EmploymentType.INTERNSHIP,
        ],
        ['Full-time exclusive commitment', EmploymentType.FULL_TIME],
        [
          'Full-time exclusive commitment, with working arrangements and team overlap agreed together.',
          EmploymentType.FULL_TIME,
        ],
        ['Long-term B2B cooperation.', EmploymentType.CONTRACT],
        [
          'Long-term B2B cooperation with a competitive compensation package.',
          EmploymentType.CONTRACT,
        ],
      ] as const)(
        'extracts employment type from "%s"',
        (description, expected) => {
          expect(extractor.extract('', description)).toBe(expected);
        },
      );
    });

    describe('False positive protection', () => {
      it.each([
        'Experience with B2B sales',
        'B2B SaaS platform',
        'Previous internship experience',
        'Trainee JavaScript AQA',
        'Trainee/junior developer',
        'Opportunity to transition to full-time employment',
      ])('preserves UNKNOWN for "%s"', (text) => {
        expect(extractor.extract(text, '')).toBe(EmploymentType.UNKNOWN);
      });
    });

    describe('Description context', () => {
      it('ignores B2B cooperation in company section', () => {
        const description = [
          'About us:',
          'Long-term B2B cooperation.',
          'Requirements:',
          'Experience with React',
        ].join('\n');

        expect(extractor.extract('', description)).toBe(EmploymentType.UNKNOWN);
      });

      it('extracts B2B cooperation after optional requirements', () => {
        const description = [
          'Nice to Have:',
          'Experience with Next.js',
          'What We Offer:',
          'Long-term B2B cooperation.',
          'Competitive compensation',
        ].join('\n');

        expect(extractor.extract('', description)).toBe(
          EmploymentType.CONTRACT,
        );
      });

      it('extracts full-time commitment from AgentCollect-like description', () => {
        const description = [
          'This is a hands-on engineering role with technical ownership.',
          'Full-time exclusive commitment, with working arrangements and team overlap agreed together.',
          'We value verified results, initiative and reliable ownership.',
          'This is not an additional part-time client.',
          'Any other ongoing paid employment, contractor work or freelance client engagements must end before the start date.',
        ].join('\n');

        expect(extractor.extract('', description)).toBe(
          EmploymentType.FULL_TIME,
        );
      });
    });

    describe('Alternative and compatible types', () => {
      it.each([
        'Часткова або повна зайнятість, гнучкий графік - обговорюємо індивідуально;',
        'Повна або часткова зайнятість',
      ])('preserves UNKNOWN for alternatives "%s"', (description) => {
        expect(extractor.extract('', description)).toBe(EmploymentType.UNKNOWN);
      });

      it('preserves existing contract priority over full-time extraction', () => {
        const description = [
          'Full-time position.',
          'Long-term B2B cooperation.',
        ].join('\n');

        expect(extractor.extract('', description)).toBe(
          EmploymentType.CONTRACT,
        );
      });
    });
  });

  describe('Other employment restrictions', () => {
    const extractor = new EmploymentTypeExtractor();

    it.each([
      'This is not an additional part-time client.',
      'This is not a secondary part-time position.',
      'Any other ongoing paid employment, contractor work or freelance client engagements must end before the start date.',
      'Other ongoing employment must end before the start date.',
    ])('ignores unrelated employment "%s"', (description) => {
      expect(extractor.extract('', description)).toBe(EmploymentType.UNKNOWN);
    });

    it('preserves actual part-time offers', () => {
      expect(extractor.extract('', 'This is a part-time role.')).toBe(
        EmploymentType.PART_TIME,
      );
    });

    it('preserves actual contract offers', () => {
      expect(extractor.extract('', 'Contract-based position.')).toBe(
        EmploymentType.CONTRACT,
      );
    });
  });
});
