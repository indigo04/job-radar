import { describe, expect, it } from 'vitest';

import { EmploymentType } from '../../enums/job.enums.js';

import {
  EmploymentTypeExtractor,
  type EmploymentExtractionStatus,
} from './employment-type-extractor.service.js';

import { resolveEmploymentType } from '../../resolvers/metadata/employment.resolver.js';

const U = EmploymentType.UNKNOWN;
const F = EmploymentType.FULL_TIME;
const P = EmploymentType.PART_TIME;
const C = EmploymentType.CONTRACT;
const I = EmploymentType.INTERNSHIP;

type DetailedCase = [
  name: string,
  title: string,
  description: string,
  expectedType: EmploymentType,
  expectedStatus: EmploymentExtractionStatus,
  expectedWorkloads: readonly EmploymentType[],
  expectedAlternatives: boolean,
];

describe('Detailed employment extraction', () => {
  const extractor = new EmploymentTypeExtractor();

  const cases: DetailedCase[] = [
    [
      'no employment evidence',
      '',
      'Knowledge of React',
      U,
      'NO_EVIDENCE',
      [],
      false,
    ],
    [
      'explicit full-time employment',
      '',
      'Full-time position',
      F,
      'RESOLVED',
      [F],
      false,
    ],
    [
      'explicit part-time employment',
      '',
      'This is a part-time role',
      P,
      'RESOLVED',
      [P],
      false,
    ],
    [
      'part-time workload with contract',
      '',
      'Part-time role. Contract-based position.',
      C,
      'RESOLVED',
      [P],
      false,
    ],
    [
      'full-time workload with internship',
      '',
      'Full-time position. Paid internship.',
      I,
      'RESOLVED',
      [F],
      false,
    ],
    [
      'English workload alternatives',
      '',
      'Full-time or part-time',
      U,
      'ALTERNATIVES',
      [F, P],
      true,
    ],
    [
      'Ukrainian workload alternatives',
      '',
      'Повна або часткова зайнятість',
      U,
      'ALTERNATIVES',
      [F, P],
      true,
    ],
    [
      'Kara Dag workload alternatives',
      '',
      'часткова або повна зайнятість, гнучкий графік — обговорюємо індивідуально;',
      U,
      'ALTERNATIVES',
      [F, P],
      true,
    ],
    [
      'conflicting workload statements',
      '',
      'Full-time position. Part-time role.',
      U,
      'CONFLICT',
      [F, P],
      false,
    ],
    [
      'competing specific employment types',
      '',
      'Internship or contract position',
      U,
      'CONFLICT',
      [],
      false,
    ],
    [
      'conflict between title and description',
      'Frontend Developer (Full-time)',
      'This is a part-time role',
      U,
      'CONFLICT',
      [F, P],
      false,
    ],
    [
      'compatible title and description',
      'Frontend Developer (Full-time)',
      'Contract-based position',
      C,
      'RESOLVED',
      [F],
      false,
    ],
    [
      'explicit title narrows description alternatives',
      'Frontend Developer (Full-time)',
      'Full-time or part-time',
      F,
      'RESOLVED',
      [F],
      false,
    ],
    [
      'contract with workload alternatives',
      '',
      'Contract-based position. Full-time or part-time.',
      C,
      'RESOLVED',
      [F, P],
      true,
    ],
    [
      'hidden workload conflict behind contract',
      'Part-time React Developer',
      'Full-time position. Contract-based position.',
      U,
      'CONFLICT',
      [F, P],
      false,
    ],
    [
      'alternatives do not hide contradictory requirements',
      '',
      [
        'Full-time or part-time.',
        'Full-time position.',
        'Part-time role.',
      ].join('\n'),
      U,
      'CONFLICT',
      [F, P],
      false,
    ],
  ];

  it.each(cases)(
    'handles %s',
    (
      _name,
      title,
      description,
      expectedType,
      expectedStatus,
      expectedWorkloads,
      expectedAlternatives,
    ) => {
      const result = extractor.extractDetailed(title, description);

      expect(result.employmentType).toBe(expectedType);

      expect(result.status).toBe(expectedStatus);

      expect(result.hasExtractionConflict).toBe(expectedStatus === 'CONFLICT');

      expect([...result.extractedWorkloads].sort()).toEqual(
        [...expectedWorkloads].sort(),
      );

      expect(result.hasWorkloadAlternatives).toBe(expectedAlternatives);
    },
  );

  describe('Evidence preservation', () => {
    it('preserves title and description evidence independently', () => {
      const result = extractor.extractDetailed(
        'Frontend Developer (Full-time)',
        'Contract-based position',
      );

      expect(result.evidence.titleTypes).toEqual([F]);

      expect(result.evidence.descriptionTypes).toEqual([C]);

      expect(result.evidence.allTypes).toHaveLength(2);

      expect(result.evidence.allTypes).toEqual(expect.arrayContaining([F, C]));
    });

    it('preserves original alternatives after workload narrowing', () => {
      const result = extractor.extractDetailed(
        'Frontend Developer (Full-time)',
        'Full-time or part-time',
      );

      expect(result.extractedWorkloads).toEqual([F]);

      expect(result.evidence.allTypes).toEqual(expect.arrayContaining([F, P]));

      expect(
        result.evidence.descriptionGroups.some(
          (group) => group.hasWorkloadAlternatives,
        ),
      ).toBe(true);
    });

    it('preserves existing scalar API title priority', () => {
      const title = 'Frontend Developer (Full-time)';

      const description = 'This is a part-time role';

      expect(extractor.extract(title, description)).toBe(F);

      expect(extractor.extractDetailed(title, description).status).toBe(
        'CONFLICT',
      );
    });
  });

  describe('Resolver interoperability', () => {
    it('detects hidden metadata workload conflict', () => {
      const extracted = extractor.extractDetailed(
        '',
        'Part-time role. Contract-based position.',
      );

      const result = resolveEmploymentType(F, extracted.employmentType, {
        hasExtractionConflict: extracted.hasExtractionConflict,

        extractedWorkloads: extracted.extractedWorkloads,

        hasWorkloadAlternatives: extracted.hasWorkloadAlternatives,
      });

      expect(result.value).toBeUndefined();
      expect(result.status).toBe('CONFLICT');
    });

    it('resolves explicit alternatives using metadata', () => {
      const extracted = extractor.extractDetailed('', 'Full-time or part-time');

      const result = resolveEmploymentType(F, extracted.employmentType, {
        hasExtractionConflict: extracted.hasExtractionConflict,

        extractedWorkloads: extracted.extractedWorkloads,

        hasWorkloadAlternatives: extracted.hasWorkloadAlternatives,
      });

      expect(result.value).toBe(F);
      expect(result.status).toBe('COMPATIBLE');
      expect(result.source).toBe('BOTH');
    });

    it('does not hide title-description conflicts behind metadata', () => {
      const extracted = extractor.extractDetailed(
        'Frontend Developer (Full-time)',
        'This is a part-time role',
      );

      const result = resolveEmploymentType(F, extracted.employmentType, {
        hasExtractionConflict: extracted.hasExtractionConflict,

        extractedWorkloads: extracted.extractedWorkloads,

        hasWorkloadAlternatives: extracted.hasWorkloadAlternatives,
      });

      expect(result.value).toBeUndefined();
      expect(result.status).toBe('CONFLICT');
    });
  });

  describe('Jobico employment audit regressions', () => {
    describe('Internship as an employment benefit', () => {
      it.each([
        [
          'Маркетолог',
          [
            'Ми пропонуємо:',
            'Графік: пн-пт, 9:00-18:00',
            'Оплачуване стажування, підтримку на вході, чітку адаптацію;',
          ].join('\n'),
        ],
        [
          'Адміністратор (офіс-менеджер)',
          [
            'Бенефіти, за які нас люблять:',
            'Курси англійської мови;',
            "навчання, стажування, кар'єрне зростання;",
          ].join('\n'),
        ],
        [
          'Gift Manager',
          [
            'Умови роботи:',
            'Позмінний графік 2/2',
            'оплачуване навчання та стажування;',
            'оплачувані дні відпустки та лікарняні;',
          ].join('\n'),
        ],
        [
          'Media Buyer',
          [
            'Ми пропонуємо:',
            'Конкурентну заробітну плату',
            'оплачуване стажування;',
            'лікарняні, відпустки, додаткові святкові дні відпочинку',
          ].join('\n'),
        ],
      ])(
        'does not classify employment benefits as internship for "%s"',
        (title, description) => {
          const extracted = extractor.extractDetailed(title, description);

          expect(extracted.employmentType).toBe(U);
          expect(extracted.status).toBe('NO_EVIDENCE');
          expect(extracted.hasExtractionConflict).toBe(false);
          expect(extracted.evidence.allTypes).not.toContain(I);

          const resolved = resolveEmploymentType(F, extracted.employmentType, {
            hasExtractionConflict: extracted.hasExtractionConflict,

            extractedWorkloads: extracted.extractedWorkloads,

            hasWorkloadAlternatives: extracted.hasWorkloadAlternatives,
          });

          expect(resolved.value).toBe(F);
          expect(resolved.status).toBe('METADATA_ONLY');
        },
      );
    });

    describe('Preservation of actual internship positions', () => {
      it.each([
        ['', 'Оплачуване стажування'],
        ['', ['Ми пропонуємо:', 'Оплачуване стажування'].join('\n')],
        [
          'Software Development Internship',
          [
            'Ми пропонуємо:',
            'Оплачуване стажування;',
            'Оплачувані відпустки та лікарняні;',
          ].join('\n'),
        ],
        [
          'Junior Developer',
          [
            'Ми пропонуємо:',
            'Запрошуємо на оплачуване стажування;',
            'Оплачувані відпустки та лікарняні;',
          ].join('\n'),
        ],
      ])(
        'preserves explicit internship evidence for "%s"',
        (title, description) => {
          const result = extractor.extractDetailed(title, description);

          expect(result.employmentType).toBe(I);
          expect(result.status).toBe('RESOLVED');
          expect(result.hasExtractionConflict).toBe(false);
        },
      );
    });

    describe('Abbreviated workload alternatives', () => {
      it.each([
        'SEO Specialist (Full | Part-time)',
        'Developer (Part / Full-time)',
        'Developer (Full-time | Part-time)',
      ])('recognizes alternatives in "%s"', (title) => {
        const result = extractor.extractDetailed(title, '');

        expect(result.employmentType).toBe(U);
        expect(result.status).toBe('ALTERNATIVES');
        expect(result.hasWorkloadAlternatives).toBe(true);
        expect(result.hasExtractionConflict).toBe(false);

        expect([...result.extractedWorkloads].sort()).toEqual([F, P].sort());

        expect(result.evidence.titleGroups).toHaveLength(1);

        expect(result.evidence.titleGroups[0].hasWorkloadAlternatives).toBe(
          true,
        );
      });

      it('resolves the 6 Weeks Agency regression', () => {
        const extracted = extractor.extractDetailed(
          'SEO Specialist (Full | Part-time)',
          [
            'Формати роботи',
            'Дистанційно з будь-якої точки світу.',
            'Повний робочий день або попроектна співпраця',
          ].join('\n'),
        );

        expect(extracted.employmentType).toBe(F);
        expect(extracted.status).toBe('RESOLVED');
        expect(extracted.hasExtractionConflict).toBe(false);
        expect(extracted.extractedWorkloads).toEqual([F]);

        expect(extracted.evidence.titleTypes).toEqual(
          expect.arrayContaining([F, P]),
        );

        expect(extracted.evidence.titleGroups[0].hasWorkloadAlternatives).toBe(
          true,
        );

        const resolved = resolveEmploymentType(C, extracted.employmentType, {
          hasExtractionConflict: extracted.hasExtractionConflict,

          extractedWorkloads: extracted.extractedWorkloads,

          hasWorkloadAlternatives: extracted.hasWorkloadAlternatives,
        });

        expect(resolved.value).toBe(C);
        expect(resolved.status).toBe('COMPATIBLE');
        expect(resolved.source).toBe('BOTH');
      });

      it('preserves independent workload contradictions', () => {
        const result = extractor.extractDetailed(
          'Developer (Full | Part-time)',
          ['Full-time position.', 'Part-time role.'].join('\n'),
        );

        expect(result.employmentType).toBe(U);
        expect(result.status).toBe('CONFLICT');
        expect(result.hasExtractionConflict).toBe(true);
      });
    });
  });
});
