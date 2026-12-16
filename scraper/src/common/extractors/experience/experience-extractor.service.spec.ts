import { describe, expect, it } from 'vitest';
import { ExperienceExtractor } from './experience-extractor.service.js';

describe('ExperienceExtractor', () => {
  const extractor = new ExperienceExtractor();

  describe('English experience requirements', () => {
    it.each([
      ['2+ years of commercial experience', 2],
      ['At least 1 year of experience', 1],
      ['6 months of experience', 0.5],
      ['1–2 years of experience', 1],
      ['2+ years of experience with React', 2],
      ['1.5 years of professional experience', 1.5],
      ['18 months of practical experience', 1.5],
      ['3 yrs of experience', 3],
    ])('extracts experience from "%s"', (text, expected) => {
      expect(extractor.extract(text)).toBe(expected);
    });
  });

  describe('Company experience regression', () => {
    it('ignores company experience from QATestLab vacancy', () => {
      const description = `
      QATestLab is an international provider of independent testing services with 20+ years of experience.

      Requirements:
      Have 2 years of commercial experience in test automation with JavaScript.
    `;

      expect(extractor.extract(description)).toBe(2);
    });

    it('ignores company experience without section headings', () => {
      const description = `
      TechCorp is a software company with 15 years of experience.

      We are looking for a developer.

      2 years of commercial experience.
    `;

      expect(extractor.extract(description)).toBe(2);
    });

    it('returns undefined when only company experience is mentioned', () => {
      const description = `
      QATestLab is an international provider of independent testing services with 20+ years of experience.
    `;

      expect(extractor.extract(description)).toBeUndefined();
    });

    it('preserves candidate experience in a company', () => {
      const description = `
      Requirements:
      2 years of experience working in a product company.
    `;

      expect(extractor.extract(description)).toBe(2);
    });

    it('preserves candidate experience in a team', () => {
      const description = `
      Requirements:
      1 year of experience working in a team.
    `;

      expect(extractor.extract(description)).toBe(1);
    });

    it('ignores Ukrainian company experience', () => {
      const description = `
      Наша компанія має 15 років досвіду.

      Вимоги:
      2 роки комерційного досвіду.
    `;

      expect(extractor.extract(description)).toBe(2);
    });
  });

  describe('English experience patterns integration', () => {
    describe('Extended experience requirements', () => {
      it.each([
        ['2+ years of commercial backend experience', 2],
        ['At least 6-9 months of hands-on industry experience', 0.5],
        ['1+ year of commercial, freelance or pet-project experience', 1],
        ['2 years working with React', 2],
        ['3 years in software development', 3],
        ['18 months of professional backend experience', 1.5],
        [
          '2 years of commercial experience with React and 3 years of professional experience with Node.js',
          3,
        ],
      ])('extracts "%s"', (description, expected) => {
        expect(extractor.extract(description)).toBe(expected);
      });
    });

    describe('No experience requirements', () => {
      it.each([
        "No commercial experience yet? That's fine.",
        'No experience yet? No problem.',
        'No experience yet? That is fine.',
        'No experience necessary.',
        'No professional experience needed.',
      ])('recognizes "%s"', (description) => {
        expect(extractor.extract(description)).toBe(0);
      });

      it('recognizes no experience in a full description', () => {
        const description = `
        This role is for you if
        You're a student or recent graduate.
        No commercial experience yet? That's fine.
        You want real production challenges.
      `;

        expect(extractor.extract(description)).toBe(0);
      });

      it('returns undefined for conflicting requirements', () => {
        const description = `
        No commercial experience required.
        2 years of commercial experience with React.
      `;

        expect(extractor.extract(description)).toBeUndefined();
      });

      it('detects conflicting requirements in one sentence', () => {
        const description =
          'No commercial experience required, but you must have 2 years of experience.';

        expect(extractor.extract(description)).toBeUndefined();
      });
    });

    describe('Optional and maximum experience', () => {
      it.each([
        'Up to 3 years of experience',
        'At most 2 years of experience',
        'No more than 3 years of experience',
        'Maximum of 2 years of experience',
        '2 years of commercial backend experience would be a plus',
        '3 years in software development is preferred',
      ])('ignores "%s"', (description) => {
        expect(extractor.extract(description)).toBeUndefined();
      });

      it('ignores extended patterns in optional sections', () => {
        const description = `
        Requirements:
        1 year of commercial experience.

        Nice to have:
        3 years of commercial backend experience.
      `;

        expect(extractor.extract(description)).toBe(1);
      });

      it('preserves required experience before an optional sentence', () => {
        const description =
          '2 years of commercial backend experience. 5 years of professional experience would be a plus.';

        expect(extractor.extract(description)).toBe(2);
      });

      it('ignores no experience statements in optional sections', () => {
        const description = `
        Requirements:
        2 years of commercial experience.

        Nice to have:
        No commercial experience yet? That's fine.
      `;

        expect(extractor.extract(description)).toBe(2);
      });
    });

    describe('Company context integration', () => {
      it('ignores company experience with extended qualifiers', () => {
        const description = `
        Our company has 15 years of professional software development experience.

        Requirements:
        2 years of commercial backend experience.
      `;

        expect(extractor.extract(description)).toBe(2);
      });

      it('preserves candidate experience in a product company', () => {
        const description =
          '2 years of commercial backend experience in a product company.';

        expect(extractor.extract(description)).toBe(2);
      });
    });
  });

  describe('Ukrainian experience patterns integration', () => {
    describe('Extended experience requirements', () => {
      it.each([
        ['Досвід роботи від 2 років', 2],

        ['Комерційний досвід: 2 роки', 2],

        ['Досвід комерційної розробки від 3 років', 3],

        ['Досвід роботи з React від 2 років', 2],

        ['Досвід роботи від 2-х років', 2],

        ['Досвід роботи від 5-ти років', 5],

        ['2 роки роботи з React', 2],

        ['3 роки комерційної розробки', 3],

        ['Від 6 місяців практичного досвіду', 0.5],

        ['1–3 роки професійного досвіду', 1],
      ])('extracts "%s"', (description, expected) => {
        expect(extractor.extract(description)).toBe(expected);
      });

      it('extracts experience from HOLYWATER TECH vacancy', () => {
        const description = `
        Вимоги:
        Комерційний досвід роботи як Full-Stack Developer від 2-ох років.
      `;

        expect(extractor.extract(description)).toBe(2);
      });
    });

    describe('No experience requirements', () => {
      it.each([
        "Досвід роботи не є обов'язковим",

        'Не вимагаємо комерційного досвіду',

        'Не потрібно мати комерційний досвід',

        'Розглядаємо кандидатів без професійного досвіду',

        'Можна без комерційного досвіду',
      ])('recognizes "%s"', (description) => {
        expect(extractor.extract(description)).toBe(0);
      });

      it('returns undefined for conflicting requirements', () => {
        const description = `
        Досвід роботи не потрібен.
        Комерційний досвід роботи від 2 років.
      `;

        expect(extractor.extract(description)).toBeUndefined();
      });
    });

    describe('Optional and maximum experience', () => {
      it.each([
        'До 3 років досвіду',

        'Не більше 2 років досвіду',

        'Досвід роботи максимум 2 роки',

        'Досвід роботи від 3 років буде перевагою',

        'Бажано мати 2 роки комерційного досвіду',
      ])('ignores "%s"', (description) => {
        expect(extractor.extract(description)).toBeUndefined();
      });

      it('ignores experience in optional sections', () => {
        const description = `
        Вимоги:
        Досвід роботи від 1 року.

        Буде перевагою:
        Досвід комерційної розробки від 3 років.
      `;

        expect(extractor.extract(description)).toBe(1);
      });

      it('preserves required experience before optional experience', () => {
        const description =
          'Досвід роботи від 2 років. Досвід розробки від 5 років буде плюсом.';

        expect(extractor.extract(description)).toBe(2);
      });
    });

    describe('Company context integration', () => {
      it('ignores Ukrainian company experience', () => {
        const description = `
        Наша компанія має 20 років досвіду.

        Вимоги:
        Досвід комерційної розробки від 2 років.
      `;

        expect(extractor.extract(description)).toBe(2);
      });

      it('ignores experience in company section', () => {
        const description = `
        Про компанію:
        15 років комерційної розробки.

        Вимоги:
        Досвід роботи від 1 року.
      `;

        expect(extractor.extract(description)).toBe(1);
      });
    });

    describe('Mixed language descriptions', () => {
      it('extracts English and Ukrainian requirements', () => {
        const description = `
        Requirements:
        2 years of commercial experience.
        Досвід роботи з React від 3 років.
      `;

        expect(extractor.extract(description)).toBe(3);
      });

      it('ignores optional English requirements', () => {
        const description = `
        Вимоги:
        Досвід роботи від 1 року.

        Nice to have:
        3 years of commercial backend experience.
      `;

        expect(extractor.extract(description)).toBe(1);
      });

      it('recognizes conflicting multilingual requirements', () => {
        const description = `
        No commercial experience required.
        Досвід роботи від 2 років.
      `;

        expect(extractor.extract(description)).toBeUndefined();
      });

      it('handles duplicate requirements in different languages', () => {
        const description = `
        2 years of commercial experience.
        2 роки комерційного досвіду.
      `;

        expect(extractor.extract(description)).toBe(2);
      });
    });
  });

  describe('Ukrainian experience requirements', () => {
    it.each([
      ['Від 2 років досвіду', 2],
      ['Від 6 місяців комерційного досвіду', 0.5],
      ['1 рік досвіду', 1],
      ['1–3 роки професійного досвіду', 1],
      ['1,5 року комерційного досвіду', 1.5],
      ['18 місяців практичного досвіду', 1.5],
    ])('extracts experience from "%s"', (text, expected) => {
      expect(extractor.extract(text)).toBe(expected);
    });
  });

  describe('No experience required', () => {
    it.each([
      'No commercial experience required',
      'No prior experience required',
      'Experience is not required',
      'Досвід роботи не потрібен',
      'Досвід не обов’язковий',
      'Без комерційного досвіду',
    ])('returns zero for "%s"', (text) => {
      expect(extractor.extract(text)).toBe(0);
    });
  });

  describe('False positives', () => {
    it.each([
      '',
      'Experience with React',
      'Salary review every 6 months',
      'Our company has 10 years of experience',
      'Our team has 15 years of experience',
      'We have 20 years of experience',
      'The project will last 6 months',
      '2 years of experience with AWS will be a plus',
      '3 years of experience with Docker preferred',
      'Наша компанія має 10 років досвіду',
    ])('ignores "%s"', (text) => {
      expect(extractor.extract(text)).toBeUndefined();
    });
  });

  describe('Multiple experience requirements', () => {
    it('returns the highest minimum requirement', () => {
      const description = [
        '2 years of experience with JavaScript.',
        '1 year of experience with React.',
        '6 months of experience with Next.js.',
      ].join('\n');

      expect(extractor.extract(description)).toBe(2);
    });

    it('ignores company experience and optional skills', () => {
      const description = [
        'About us:',
        '10 years of experience in the industry.',
        'Requirements:',
        '2 years of commercial experience.',
        'Nice to have:',
        '3 years of experience with AWS.',
      ].join('\n');

      expect(extractor.extract(description)).toBe(2);
    });

    it('resumes extraction after an optional section', () => {
      const description = [
        'Nice to have:',
        '5 years of experience with AWS.',
        'Requirements:',
        '1 year of experience with React.',
      ].join('\n');

      expect(extractor.extract(description)).toBe(1);
    });

    it('returns undefined for optional experience only', () => {
      const description = [
        'Nice to have:',
        '2 years of experience with Docker.',
      ].join('\n');

      expect(extractor.extract(description)).toBeUndefined();
    });

    it('returns undefined for conflicting requirements', () => {
      const description = [
        'No commercial experience required.',
        '2 years of commercial experience.',
      ].join('\n');

      expect(extractor.extract(description)).toBeUndefined();
    });
  });

  describe('Multiple no-experience qualifiers integration', () => {
    const extractor = new ExperienceExtractor();

    it.each([
      'No previous professional experience required.',
      'No prior commercial experience required.',
      'No previous commercial experience is required.',
      'No prior professional work experience required.',
      'No previous professional experience is needed.',
      "No previous commercial experience yet? That's fine.",
    ])('extracts zero from "%s"', (description) => {
      expect(extractor.extract(description)).toBe(0);
    });

    it('extracts zero from a complete job description', () => {
      const description = `
      We are looking for a Junior Software Developer.

      Requirements:
      Basic knowledge of JavaScript and TypeScript.
      No previous professional experience required.

      What we offer:
      Mentorship and professional development.
    `;

      expect(extractor.extract(description)).toBe(0);
    });

    it('does not confuse company experience with candidate requirements', () => {
      const description = `
      About us:
      Our company has 10 years of experience.

      Requirements:
      No previous professional experience required.
    `;

      expect(extractor.extract(description)).toBe(0);
    });

    it('returns undefined for conflicting requirements', () => {
      const description = `
      Requirements:
      No previous professional experience required.
      2 years of commercial experience.
    `;

      expect(extractor.extract(description)).toBeUndefined();
    });

    it('ignores no-experience statements in optional sections', () => {
      const description = `
      Requirements:
      2 years of commercial experience.

      Nice to have:
      No previous professional experience required.
    `;

      expect(extractor.extract(description)).toBe(2);
    });
  });

  describe('Extended experience regression cases', () => {
    it('extracts the maximum required experience from United Tech requirements', () => {
      const description = [
        "It's all about you",
        '5+ years in front-end or fullstack development, including 2+ years with Vue.js',
        '1+ years with Node.js development',
        '1+ years of frontend or fullstack team leadership',
        'Proven experience working with modern front-end and AI tools',
        'Strong knowledge of Vue 3, including Composition API',
      ].join('\n');

      expect(extractor.extract(description)).toBe(5);
    });

    it('ignores optional technology experience', () => {
      const description = [
        'Requirements:',
        '2+ years with Vue.js',
        'Nice to have:',
        '5+ years with Node.js development',
      ].join('\n');

      expect(extractor.extract(description)).toBe(2);
    });

    it('supports technology experience measured in months', () => {
      expect(extractor.extract('6 months with TypeScript')).toBe(0.5);
    });

    it.each([
      'Our company has 5+ years in frontend development.',
      'Nice to have: 2+ years with Vue.js',
      'Up to 2 years with Vue.js',
      '5+ years in the market',
      '5+ years of product history',
    ])(
      'rejects non-required or unrelated experience in "%s"',
      (description) => {
        expect(extractor.extract(description)).toBeUndefined();
      },
    );
  });

  describe('Seniority-specific experience requirements', () => {
    it('selects the minimum across alternative seniority groups', () => {
      const description = [
        'Requirements',
        'Middle',
        '3+ years of commercial backend development experience.',
        'Senior',
        '5+ years of commercial backend development experience.',
      ].join('\n');

      expect(extractor.extract(description)).toBe(3);
    });

    it('uses the maximum within each seniority group', () => {
      const description = [
        'Requirements:',
        'Middle:',
        '3 years of backend experience',
        '2 years of experience with Python',
        'Senior:',
        '5 years of backend experience',
        '4 years of experience with Python',
      ].join('\n');

      expect(extractor.extract(description)).toBe(3);
    });

    it('preserves common requirements for all seniority groups', () => {
      const description = [
        'Requirements:',
        '4 years of commercial experience',
        'Middle:',
        '3 years of backend experience',
        'Senior:',
        '5 years of backend experience',
      ].join('\n');

      expect(extractor.extract(description)).toBe(4);
    });

    it('ignores optional experience after seniority groups', () => {
      const description = [
        'Requirements:',
        'Junior:',
        '1 year of experience',
        'Middle:',
        '3 years of experience',
        'Nice to have:',
        '5 years of experience with Docker',
      ].join('\n');

      expect(extractor.extract(description)).toBe(1);
    });

    it('preserves the default policy for a single seniority group', () => {
      const description = [
        'Requirements:',
        'Senior:',
        '3 years of backend experience',
        '5 years of commercial experience',
      ].join('\n');

      expect(extractor.extract(description)).toBe(5);
    });

    it('does not infer a lower requirement from incomplete seniority evidence', () => {
      const description = [
        'Requirements:',
        'Middle:',
        'Knowledge of React',
        'Senior:',
        '5 years of commercial experience',
      ].join('\n');

      expect(extractor.extract(description)).toBe(5);
    });

    it('does not treat seniority headings outside requirements as alternatives', () => {
      const description = [
        'Middle:',
        '3 years of experience',
        'Senior:',
        '5 years of experience',
      ].join('\n');

      expect(extractor.extract(description)).toBe(5);
    });

    it('preserves existing no-experience conflict handling', () => {
      const description = [
        'Requirements:',
        'Junior:',
        'No commercial experience required.',
        'Middle:',
        '3 years of commercial experience',
      ].join('\n');

      expect(extractor.extract(description)).toBeUndefined();
    });
  });
});
