import { describe, expect, it } from 'vitest';

import { WorkFormat } from '../../enums/job.enums.js';

import {
  WorkFormatExtractor,
  type WorkFormatExtractionStatus,
} from './work-format-extractor.service.js';

import { OfficeAttendance } from './work-format-office-attendance.js';

type DetailedCase = [
  name: string,
  title: string,
  description: string,
  expectedFormat: WorkFormat,
  expectedStatus: WorkFormatExtractionStatus,
  expectedConflict: boolean,
  expectedMandatoryAttendance: boolean,
  expectedOptionalAttendance: boolean,
];

const U = WorkFormat.UNKNOWN;
const R = WorkFormat.REMOTE;
const H = WorkFormat.HYBRID;
const O = WorkFormat.OFFICE;

describe('WorkFormat detailed extraction', () => {
  const extractor = new WorkFormatExtractor();

  const cases: DetailedCase[] = [
    [
      'no work format evidence',
      'Software Developer',
      'Knowledge of React and TypeScript',
      U,
      'NO_EVIDENCE',
      false,
      false,
      false,
    ],
    [
      'technical context is not work format evidence',
      '',
      'Remote Desktop Protocol',
      U,
      'NO_EVIDENCE',
      false,
      false,
      false,
    ],
    [
      'mandatory attendance without work format',
      '',
      'Weekly office attendance is required.',
      U,
      'PARTIAL_EVIDENCE',
      false,
      true,
      false,
    ],
    [
      'optional attendance without work format',
      '',
      'Office attendance is optional.',
      U,
      'PARTIAL_EVIDENCE',
      false,
      false,
      true,
    ],
    [
      'explicit remote format',
      '',
      'Fully remote',
      R,
      'RESOLVED',
      false,
      false,
      false,
    ],
    [
      'explicit hybrid format',
      '',
      'Hybrid work',
      H,
      'RESOLVED',
      false,
      false,
      false,
    ],
    [
      'explicit office format',
      '',
      'Office-based position',
      O,
      'RESOLVED',
      false,
      false,
      false,
    ],
    [
      'alternative office and remote formats',
      '',
      'Remote or office',
      R,
      'RESOLVED',
      false,
      false,
      false,
    ],
    [
      'contradictory remote and office formats',
      '',
      'Remote work. Office-based position.',
      U,
      'CONFLICT',
      true,
      false,
      false,
    ],
    [
      'contradictory remote and hybrid formats',
      '',
      'Remote work. Hybrid work.',
      U,
      'CONFLICT',
      true,
      false,
      false,
    ],
    [
      'contradiction between title and description',
      'Developer - Fully remote',
      'Office-based position',
      U,
      'CONFLICT',
      true,
      false,
      false,
    ],
    [
      'remote with mandatory attendance',
      '',
      'Remote work. Weekly office attendance is required.',
      H,
      'RESOLVED',
      false,
      true,
      false,
    ],
    [
      'remote with optional attendance',
      '',
      'Remote work. Office attendance is optional.',
      R,
      'RESOLVED',
      false,
      false,
      true,
    ],
    [
      'remote with contradictory attendance',
      '',
      [
        'Remote work.',
        'Weekly office attendance is required.',
        'Office attendance is optional.',
      ].join('\n'),
      U,
      'CONFLICT',
      true,
      true,
      true,
    ],
    [
      'contradictory attendance without work format',
      '',
      [
        'Weekly office attendance is required.',
        'Office attendance is optional.',
      ].join('\n'),
      U,
      'CONFLICT',
      true,
      true,
      true,
    ],
  ];

  it.each(cases)(
    'handles %s',
    (
      _name,
      title,
      description,
      expectedFormat,
      expectedStatus,
      expectedConflict,
      expectedMandatoryAttendance,
      expectedOptionalAttendance,
    ) => {
      const result = extractor.extractDetailed(title, description);

      expect(result.format).toBe(expectedFormat);

      expect(result.status).toBe(expectedStatus);

      expect(result.hasExtractionConflict).toBe(expectedConflict);

      expect(result.hasMandatoryOfficeAttendance).toBe(
        expectedMandatoryAttendance,
      );

      expect(result.hasOptionalOfficeAttendance).toBe(
        expectedOptionalAttendance,
      );

      // Preserve the existing public API.
      expect(extractor.extract(title, description)).toBe(expectedFormat);
    },
  );

  it('preserves conflicting format evidence', () => {
    const result = extractor.extractDetailed(
      '',
      'Remote work. Office-based position.',
    );

    expect(result.evidence.formats).toHaveLength(2);

    expect(result.evidence.formats).toEqual(expect.arrayContaining([R, O]));

    expect(result.evidence.attendance).toEqual([]);
  });

  it('preserves original evidence before hybrid resolution', () => {
    const result = extractor.extractDetailed(
      '',
      'Remote work. Weekly office attendance is required.',
    );

    expect(result.format).toBe(H);

    expect(result.evidence.formats).toContain(R);

    expect(result.evidence.formats).not.toContain(H);

    expect(result.evidence.attendance).toContain(OfficeAttendance.MANDATORY);
  });

  describe('Extended alternative integration', () => {
    it.each([
      'Remote або гібридна робота, на вибір',

      'Формат роботи - віддалено або гібрид (на вибір)',

      'Option to work in the office or remotely',

      'Remote/hybrid work options',

      'Формат роботи: remote / hybrid / office',

      'Flexible remote or hybrid work within Europe',

      'Flexible working location (Remote/Office/Mixed)',

      'Формат — ремоут з України або робота з офісу',

      'Формат роботи — віддалено або в офісі в Тернополі',

      'Можливість працювати віддалено, у гібридному форматі або з нашого офісу в Києві',
    ])('recognizes remote availability in "%s"', (description) => {
      const result = extractor.extractDetailed('', description);

      expect(result.format).toBe(R);
      expect(result.status).toBe('RESOLVED');
      expect(result.hasExtractionConflict).toBe(false);

      expect(result.hasMandatoryOfficeAttendance).toBe(false);
    });

    it('recognizes hybrid availability without inferring remote', () => {
      const result = extractor.extractDetailed(
        '',
        'офісний / гібридний формат',
      );

      expect(result.format).toBe(H);
      expect(result.status).toBe('RESOLVED');
      expect(result.hasExtractionConflict).toBe(false);
    });

    it('preserves contradictions outside the alternative statement', () => {
      const result = extractor.extractDetailed(
        '',
        ['Remote/hybrid work options.', 'Office-based position.'].join('\n'),
      );

      expect(result.format).toBe(U);
      expect(result.status).toBe('CONFLICT');
      expect(result.hasExtractionConflict).toBe(true);
    });
  });

  describe('Explicit hybrid schedule integration', () => {
    it.each([
      '3 дні в офісі / 2 дні віддалено',

      '2 days remotely and 3 days in the office',

      [
        'We are looking for a specialist.',
        'Бронювання 100%, повна зайнятість, гібридний формат (3 офіс/2 віддалено).',
        'Офіс Київ, Правий берег, в межах міста.',
      ].join('\n'),

      [
        'Ми пропонуємо:',
        'Стабільність та прозорі умови роботи.',
        'Гібридний формат: офіс у Києві (9:00–18:00) з можливістю часткової віддаленої роботи.',
        'Повний технічний сетап.',
      ].join('\n'),
    ])('resolves HYBRID from "%s"', (description) => {
      const result = extractor.extractDetailed('', description);

      expect(result.format).toBe(H);
      expect(result.status).toBe('RESOLVED');
      expect(result.hasExtractionConflict).toBe(false);
      expect(result.evidence.formats).toEqual([H]);
    });

    it('preserves separate contradictory evidence', () => {
      const result = extractor.extractDetailed(
        '',
        ['Fully remote.', 'Гібридний формат (3 офіс/2 віддалено).'].join('\n'),
      );

      expect(result.format).toBe(U);
      expect(result.status).toBe('CONFLICT');
      expect(result.hasExtractionConflict).toBe(true);
      expect(result.evidence.formats).toEqual(expect.arrayContaining([R, H]));
    });
  });

  describe('Conditional and limited work arrangements', () => {
    it.each([
      'Work from home a few days per month',

      'Opportunity to work remotely 1 day per week',
    ])('preserves partial evidence from "%s"', (description) => {
      const result = extractor.extractDetailed('', description);

      expect(result.format).toBe(U);
      expect(result.status).toBe('PARTIAL_EVIDENCE');
      expect(result.hasExtractionConflict).toBe(false);
      expect(result.hasLimitedRemoteSchedule).toBe(true);
      expect(result.evidence.formats).toEqual([]);
    });

    it('preserves current remote format with conditional hybrid availability', () => {
      const result = extractor.extractDetailed(
        '',
        [
          'Формат роботи: віддалений.',
          'Водночас клієнт має офіс у Києві, тому за бажанням і наявності можливості можна розглянути гібридний формат роботи.',
        ].join('\n'),
      );

      expect(result.format).toBe(R);
      expect(result.status).toBe('RESOLVED');
      expect(result.hasExtractionConflict).toBe(false);
      expect(result.hasLimitedRemoteSchedule).toBe(false);
    });

    it('preserves current office format before probation ends', () => {
      const result = extractor.extractDetailed(
        '',
        [
          'Формат роботи: офіс, після випробувального терміну — гібридний',
          'Роботу в київському офісі з можливістю переходу на гібридний формат після випробувального терміну.',
        ].join('\n'),
      );

      expect(result.format).toBe(O);
      expect(result.status).toBe('RESOLVED');
      expect(result.hasExtractionConflict).toBe(false);
    });

    it('does not infer remote from conditional hybrid alone', () => {
      const result = extractor.extractDetailed(
        '',
        'За бажанням можна розглянути гібридний формат роботи.',
      );

      expect(result.format).toBe(U);
      expect(result.status).toBe('NO_EVIDENCE');
    });

    it.each(['Fully remote.', 'Office-based position.'])(
      'preserves contradictory evidence from "%s"',
      (format) => {
        const result = extractor.extractDetailed(
          '',
          [format, 'Work remotely 1 day per week.'].join('\n'),
        );

        expect(result.format).toBe(U);
        expect(result.status).toBe('CONFLICT');
        expect(result.hasExtractionConflict).toBe(true);
        expect(result.hasLimitedRemoteSchedule).toBe(true);
      },
    );

    it('preserves compatible hybrid evidence', () => {
      const result = extractor.extractDetailed(
        '',
        ['Hybrid work.', 'Work remotely 1 day per week.'].join('\n'),
      );

      expect(result.format).toBe(H);
      expect(result.status).toBe('RESOLVED');
      expect(result.hasExtractionConflict).toBe(false);
      expect(result.hasLimitedRemoteSchedule).toBe(true);
    });
  });

  describe('Detailed alternative evidence', () => {
    it.each([
      ['Remote/hybrid work options', [R, H]],
      ['Option to work in the office or remotely', [R, O]],
      ['Flexible working location (Remote/Office/Mixed)', [R, H, O]],
    ] as const)('preserves alternatives from "%s"', (description, expected) => {
      const result = extractor.extractDetailed('', description);

      expect(result.format).toBe(R);
      expect(result.status).toBe('RESOLVED');
      expect(result.availableFormats).toEqual(expected);

      expect(result.evidence.alternativeGroups).toHaveLength(1);

      expect(result.evidence.alternativeGroups[0]).toEqual(
        expect.arrayContaining([...expected]),
      );
    });

    it('intersects multiple alternative groups', () => {
      const result = extractor.extractDetailed(
        '',
        ['Remote or hybrid.', 'Remote or office.'].join('\n'),
      );

      expect(result.format).toBe(R);
      expect(result.availableFormats).toEqual([R]);

      expect(result.evidence.alternativeGroups).toHaveLength(2);
    });

    it('does not broaden standalone work format evidence', () => {
      const result = extractor.extractDetailed(
        '',
        ['Remote or hybrid.', 'Fully remote.'].join('\n'),
      );

      expect(result.format).toBe(R);
      expect(result.availableFormats).toEqual([]);

      expect(result.evidence.alternativeGroups).toHaveLength(1);
    });

    it('does not use alternatives to hide contradictions', () => {
      const result = extractor.extractDetailed(
        '',
        ['Remote or hybrid.', 'Office-based position.'].join('\n'),
      );

      expect(result.format).toBe(U);
      expect(result.status).toBe('CONFLICT');
      expect(result.hasExtractionConflict).toBe(true);
      expect(result.availableFormats).toEqual([]);
    });
  });
});
