import { describe, expect, it } from 'vitest';
import { Seniority } from '../../enums/job.enums.js';
import { SeniorityExtractor } from './seniority-extractor.service.js';

describe('SeniorityExtractor', () => {
  const extractor = new SeniorityExtractor();

  describe('Title priority', () => {
    it.each([
      [
        'Junior Frontend Developer',
        'Mentorship from Senior Engineers',
        Seniority.JUNIOR,
      ],
      [
        'Strong Junior Developer',
        'Experience with React',
        Seniority.STRONG_JUNIOR,
      ],
      [
        'Middle Backend Developer',
        'Work with Senior Developers',
        Seniority.MIDDLE,
      ],
      [
        'Senior Software Engineer',
        'We are looking for a Junior Developer',
        Seniority.SENIOR,
      ],
      [
        'Intern Full Stack Engineer',
        'Mentorship from a Senior Software Engineer',
        Seniority.TRAINEE,
      ],
      ['Lead Blockchain Engineer', '', Seniority.LEAD],
    ])('prioritizes title "%s"', (title, description, expected) => {
      expect(extractor.extract(title, description)).toBe(expected);
    });
  });

  describe('Description fallback', () => {
    it.each([
      [
        'Full Stack Engineer',
        'We are looking for a Senior Full Stack Engineer.',
        Seniority.SENIOR,
      ],
      [
        'Frontend Developer',
        "We're hiring a Junior Frontend Developer.",
        Seniority.JUNIOR,
      ],
      [
        'Backend Developer',
        'We are seeking a Middle Backend Developer.',
        Seniority.MIDDLE,
      ],
      [
        'React Developer',
        'Looking for a Strong Junior React Developer.',
        Seniority.STRONG_JUNIOR,
      ],
      [
        'Software Engineer',
        'We need a Lead Software Engineer.',
        Seniority.LEAD,
      ],
      [
        'Frontend Developer',
        'We are looking for a Trainee Frontend Developer.',
        Seniority.TRAINEE,
      ],
      [
        'Frontend Developer',
        'Шукаємо Junior Frontend розробника.',
        Seniority.JUNIOR,
      ],
      [
        'Blockchain Developer',
        'Запрошуємо Middle Blockchain Developer.',
        Seniority.MIDDLE,
      ],
    ])('extracts seniority for "%s"', (title, description, expected) => {
      expect(extractor.extract(title, description)).toBe(expected);
    });
  });

  describe('Explicit seniority fields', () => {
    it.each([
      ['Seniority: Junior', Seniority.JUNIOR],
      ['Seniority level: Middle', Seniority.MIDDLE],
      ['Experience level: Senior', Seniority.SENIOR],
      ['Job level: Strong Junior', Seniority.STRONG_JUNIOR],
      ['Рівень позиції: Junior', Seniority.JUNIOR],
    ])('extracts "%s"', (description, expected) => {
      expect(extractor.extract('Software Developer', description)).toBe(
        expected,
      );
    });
  });

  describe('False positives', () => {
    it.each([
      '',
      'Experience with React and TypeScript.',
      'You will work with Senior Developers.',
      'Mentorship from a Senior Software Engineer.',
      'Collaborate closely with our Tech Lead.',
      '2 years of commercial experience.',
      'Our team consists of Middle and Senior Engineers.',
      'We offer mentorship from experienced developers.',
    ])('ignores "%s"', (description) => {
      expect(extractor.extract('Software Developer', description)).toBe(
        Seniority.UNKNOWN,
      );
    });
  });

  describe('Conflicting and repeated levels', () => {
    it('returns unknown for conflicting descriptions', () => {
      const description = [
        'We are looking for a Junior Developer.',
        'Seniority: Senior',
      ].join('\n');

      expect(extractor.extract('Software Developer', description)).toBe(
        Seniority.UNKNOWN,
      );
    });

    it('accepts repeated matching levels', () => {
      const description = [
        'We are looking for a Junior Developer.',
        'Seniority: Junior',
      ].join('\n');

      expect(extractor.extract('Software Developer', description)).toBe(
        Seniority.JUNIOR,
      );
    });

    it('normalizes Unicode hyphens', () => {
      expect(
        extractor.extract(
          'Software Developer',
          'We are looking for a Strong\u2011Junior Developer.',
        ),
      ).toBe(Seniority.STRONG_JUNIOR);
    });
  });

  describe('Context-aware title extraction', () => {
    it.each([
      ['Junior Developer with Senior mentorship', '', Seniority.JUNIOR],
      ['Developer reporting to Tech Lead', '', Seniority.UNKNOWN],
      [
        'Developer reporting to Tech Lead',
        'We are looking for a Junior Developer.',
        Seniority.JUNIOR,
      ],
      ['Developer for Middle East market', '', Seniority.UNKNOWN],
      [
        'Junior Developer for Middle East market',
        'We offer mentorship from Senior Developers.',
        Seniority.JUNIOR,
      ],
      ['Strong Junior / Low Middle Developer', '', Seniority.MIDDLE],
      ['Senior Developer mentoring Junior Developers', '', Seniority.SENIOR],
      ['Head of Engineering', '', Seniority.LEAD],
    ])('extracts contextual title "%s"', (title, description, expected) => {
      expect(extractor.extract(title, description)).toBe(expected);
    });
  });

  describe('Context-aware description extraction', () => {
    it.each([
      [
        'Software Developer',
        'We are looking for a Junior Developer to work with Senior Engineers.',
        Seniority.JUNIOR,
      ],
      [
        'Frontend Developer',
        'Join us as a Strong Junior Frontend Developer.',
        Seniority.STRONG_JUNIOR,
      ],
      [
        'Software Engineer',
        'Our ideal candidate is a Middle Engineer.',
        Seniority.MIDDLE,
      ],
      ['Software Developer', 'Шукаємо мідл-розробника.', Seniority.MIDDLE],
      [
        'Software Developer',
        'We are not hiring Senior Developers.',
        Seniority.UNKNOWN,
      ],
      [
        'Software Developer',
        'We are looking for a Developer with Senior mentorship.',
        Seniority.UNKNOWN,
      ],
      [
        'Software Developer',
        'We are looking for a Junior / Middle Developer.',
        Seniority.MIDDLE,
      ],
      [
        'Junior Software Developer',
        'We are looking for a Senior Developer.',
        Seniority.JUNIOR,
      ],
    ])(
      'extracts contextual description for "%s"',
      (title, description, expected) => {
        expect(extractor.extract(title, description)).toBe(expected);
      },
    );
  });

  describe('Multiple seniority levels API', () => {
    it.each([
      ['Junior Developer', '', [Seniority.JUNIOR]],
      ['Junior / Middle Developer', '', [Seniority.JUNIOR, Seniority.MIDDLE]],
      [
        'Junior - Middle Developer',
        '',
        [Seniority.JUNIOR, Seniority.STRONG_JUNIOR, Seniority.MIDDLE],
      ],
      [
        'Strong Junior / Low Middle Developer',
        '',
        [Seniority.STRONG_JUNIOR, Seniority.MIDDLE],
      ],
      [
        'Software Developer',
        'We are looking for a Junior to Middle Developer.',
        [Seniority.JUNIOR, Seniority.STRONG_JUNIOR, Seniority.MIDDLE],
      ],
      [
        'Software Developer',
        'Seniority: Junior / Middle\nWe are looking for a Middle Developer.',
        [Seniority.MIDDLE],
      ],
      [
        'Software Developer',
        'Seniority: Junior / Middle\nWe are looking for a Junior Developer.',
        [Seniority.JUNIOR],
      ],
      ['Software Developer', 'Seniority: Junior\nSeniority: Senior', []],
      [
        'Junior / Middle Developer',
        'We are looking for a Senior Developer.',
        [Seniority.JUNIOR, Seniority.MIDDLE],
      ],
      ['Software Developer', '2 years of commercial experience.', []],
    ])(
      'extracts all accepted levels for "%s"',
      (title, description, expected) => {
        expect(extractor.extractLevels(title, description)).toEqual(expected);

        expect(extractor.extract(title, description)).toBe(
          expected.at(-1) ?? Seniority.UNKNOWN,
        );
      },
    );
  });

  describe('Detailed seniority extraction', () => {
    it('preserves title priority and reports conflicts', () => {
      const title = 'Junior Developer';

      const description = 'We are looking for a Senior Developer.';

      const result = extractor.extractDetailed(title, description);

      expect(result).toEqual({
        seniority: Seniority.JUNIOR,

        levels: [Seniority.JUNIOR],

        status: 'CONFLICT',
        source: 'TITLE',

        conflicts: ['TITLE_DESCRIPTION_DISAGREEMENT'],

        evidence: {
          titleLevels: [Seniority.JUNIOR],

          descriptionCandidates: [[Seniority.SENIOR]],

          descriptionConsensus: [Seniority.SENIOR],
        },
      });

      expect(extractor.extract(title, description)).toBe(Seniority.JUNIOR);

      expect(extractor.extractLevels(title, description)).toEqual([
        Seniority.JUNIOR,
      ]);
    });

    it('distinguishes conflicting descriptions from missing information', () => {
      const title = 'Software Developer';

      const description = [
        'Seniority: Junior',
        'We are looking for a Senior Developer.',
      ].join('\n');

      const result = extractor.extractDetailed(title, description);

      expect(result.status).toBe('CONFLICT');
      expect(result.source).toBe('DESCRIPTION');

      expect(result.seniority).toBe(Seniority.UNKNOWN);

      expect(result.levels).toEqual([]);

      expect(result.conflicts).toEqual(['DESCRIPTION_DISAGREEMENT']);
    });

    it('reports unknown when no candidate evidence exists', () => {
      const result = extractor.extractDetailed(
        'Software Developer',
        '2 years of commercial experience.',
      );

      expect(result).toEqual({
        seniority: Seniority.UNKNOWN,
        levels: [],
        status: 'UNKNOWN',
        source: 'NONE',
        conflicts: [],

        evidence: {
          titleLevels: [],
          descriptionCandidates: [],
          descriptionConsensus: [],
        },
      });
    });

    it('preserves title alternatives when description is compatible', () => {
      const result = extractor.extractDetailed(
        'Junior / Middle Developer',
        'We are looking for a Middle Developer.',
      );

      expect(result.levels).toEqual([Seniority.JUNIOR, Seniority.MIDDLE]);

      expect(result.status).toBe('RESOLVED');
      expect(result.source).toBe('TITLE');
      expect(result.conflicts).toEqual([]);

      expect(result.evidence.descriptionConsensus).toEqual([Seniority.MIDDLE]);
    });

    it('resolves overlapping description candidates', () => {
      const result = extractor.extractDetailed(
        'Software Developer',
        [
          'Seniority: Junior to Middle',
          'We are looking for a Strong Junior Developer.',
        ].join('\n'),
      );

      expect(result.seniority).toBe(Seniority.STRONG_JUNIOR);

      expect(result.levels).toEqual([Seniority.STRONG_JUNIOR]);

      expect(result.status).toBe('RESOLVED');
      expect(result.source).toBe('DESCRIPTION');

      expect(result.conflicts).toEqual([]);
    });

    it('reports internal description conflicts even when title exists', () => {
      const result = extractor.extractDetailed(
        'Junior Developer',
        ['Seniority: Junior', 'We are looking for a Senior Developer.'].join(
          '\n',
        ),
      );

      expect(result.seniority).toBe(Seniority.JUNIOR);

      expect(result.levels).toEqual([Seniority.JUNIOR]);

      expect(result.status).toBe('CONFLICT');
      expect(result.source).toBe('TITLE');

      expect(result.conflicts).toEqual(['DESCRIPTION_DISAGREEMENT']);
    });
  });

  describe('Offline diagnostics regression cases', () => {
    it('resolves explicit candidate levels from cleo.finance vacancy', () => {
      const result = extractor.extractDetailed(
        'AI/Agentic C# .NET Developer in Trading Startup',
        'We are open to hire all skill levels [junior/medior/senior], and optionally looking for somebody with strong DevOps skills.',
      );

      expect(result.levels).toEqual([
        Seniority.JUNIOR,
        Seniority.MIDDLE,
        Seniority.SENIOR,
      ]);

      expect(result.seniority).toBe(Seniority.SENIOR);

      expect(result.status).toBe('RESOLVED');

      expect(result.source).toBe('DESCRIPTION');

      expect(result.conflicts).toEqual([]);
    });

    it('resolves Ukrainian hiring statement from Storinky vacancy', () => {
      const result = extractor.extractDetailed(
        'Front-end developer',
        'Книжкова платформа Storinky шукає в свою команду trainee/junior (або вище) Front-end developer',
      );

      expect(result.levels).toEqual([Seniority.TRAINEE, Seniority.JUNIOR]);

      expect(result.seniority).toBe(Seniority.JUNIOR);

      expect(result.status).toBe('RESOLVED');

      expect(result.source).toBe('DESCRIPTION');

      expect(result.conflicts).toEqual([]);
    });
  });
});
