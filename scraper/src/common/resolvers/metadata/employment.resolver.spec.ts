import { describe, expect, it } from 'vitest';

import { EmploymentType } from '../../enums/job.enums.js';

import {
  resolveEmploymentType,
  type EmploymentResolutionContext,
} from './employment.resolver.js';

import type {
  MetadataResolutionStatus,
  MetadataResolutionSource,
} from './metadata-resolution.types.js';

const U = EmploymentType.UNKNOWN;
const F = EmploymentType.FULL_TIME;
const P = EmploymentType.PART_TIME;
const C = EmploymentType.CONTRACT;
const I = EmploymentType.INTERNSHIP;

type ResolutionCase = [
  metadata: EmploymentType | undefined,
  extracted: EmploymentType | undefined,
  expectedValue: EmploymentType | undefined,
  expectedStatus: MetadataResolutionStatus,
  expectedSource: MetadataResolutionSource,
];

describe('EmploymentType Resolver', () => {
  describe('Resolution matrix', () => {
    const cases: ResolutionCase[] = [
      // Missing metadata
      [undefined, undefined, undefined, 'UNKNOWN', 'NONE'],
      [undefined, U, undefined, 'UNKNOWN', 'NONE'],
      [undefined, F, F, 'EXTRACTION_ONLY', 'EXTRACTION'],
      [undefined, P, P, 'EXTRACTION_ONLY', 'EXTRACTION'],
      [undefined, C, C, 'EXTRACTION_ONLY', 'EXTRACTION'],
      [undefined, I, I, 'EXTRACTION_ONLY', 'EXTRACTION'],

      // Unknown metadata
      [U, undefined, undefined, 'UNKNOWN', 'NONE'],
      [U, U, undefined, 'UNKNOWN', 'NONE'],
      [U, F, F, 'EXTRACTION_ONLY', 'EXTRACTION'],
      [U, P, P, 'EXTRACTION_ONLY', 'EXTRACTION'],
      [U, C, C, 'EXTRACTION_ONLY', 'EXTRACTION'],
      [U, I, I, 'EXTRACTION_ONLY', 'EXTRACTION'],

      // Full-time metadata
      [F, undefined, F, 'METADATA_ONLY', 'METADATA'],
      [F, U, F, 'METADATA_ONLY', 'METADATA'],
      [F, F, F, 'AGREEMENT', 'BOTH'],
      [F, P, undefined, 'CONFLICT', 'NONE'],
      [F, C, C, 'COMPATIBLE', 'BOTH'],
      [F, I, I, 'COMPATIBLE', 'BOTH'],

      // Part-time metadata
      [P, undefined, P, 'METADATA_ONLY', 'METADATA'],
      [P, U, P, 'METADATA_ONLY', 'METADATA'],
      [P, F, undefined, 'CONFLICT', 'NONE'],
      [P, P, P, 'AGREEMENT', 'BOTH'],
      [P, C, C, 'COMPATIBLE', 'BOTH'],
      [P, I, I, 'COMPATIBLE', 'BOTH'],

      // Contract metadata
      [C, undefined, C, 'METADATA_ONLY', 'METADATA'],
      [C, U, C, 'METADATA_ONLY', 'METADATA'],
      [C, F, C, 'COMPATIBLE', 'BOTH'],
      [C, P, C, 'COMPATIBLE', 'BOTH'],
      [C, C, C, 'AGREEMENT', 'BOTH'],
      [C, I, undefined, 'CONFLICT', 'NONE'],

      // Internship metadata
      [I, undefined, I, 'METADATA_ONLY', 'METADATA'],
      [I, U, I, 'METADATA_ONLY', 'METADATA'],
      [I, F, I, 'COMPATIBLE', 'BOTH'],
      [I, P, I, 'COMPATIBLE', 'BOTH'],
      [I, C, undefined, 'CONFLICT', 'NONE'],
      [I, I, I, 'AGREEMENT', 'BOTH'],
    ];

    it.each(cases)(
      'resolves metadata=%s and extracted=%s',
      (metadata, extracted, expectedValue, expectedStatus, expectedSource) => {
        const result = resolveEmploymentType(metadata, extracted);

        expect(result).toEqual({
          value: expectedValue,
          status: expectedStatus,
          source: expectedSource,

          evidence: {
            metadata,
            extracted,
            hasExtractionConflict: false,

            extractedWorkloads:
              extracted === F || extracted === P ? [extracted] : [],

            hasWorkloadAlternatives: false,
          },
        });
      },
    );
  });

  describe('Detailed workload evidence', () => {
    type DetailedCase = [
      name: string,
      metadata: EmploymentType | undefined,
      extracted: EmploymentType | undefined,
      context: EmploymentResolutionContext,
      expectedValue: EmploymentType | undefined,
      expectedStatus: MetadataResolutionStatus,
      expectedSource: MetadataResolutionSource,
    ];

    const cases: DetailedCase[] = [
      [
        'detects part-time workload hidden behind contract',
        F,
        C,
        { extractedWorkloads: [P] },
        undefined,
        'CONFLICT',
        'NONE',
      ],
      [
        'detects full-time workload hidden behind internship',
        P,
        I,
        { extractedWorkloads: [F] },
        undefined,
        'CONFLICT',
        'NONE',
      ],
      [
        'preserves compatible full-time contract',
        F,
        C,
        { extractedWorkloads: [F] },
        C,
        'COMPATIBLE',
        'BOTH',
      ],
      [
        'detects contradictory workloads behind contract',
        F,
        C,
        { extractedWorkloads: [F, P] },
        undefined,
        'CONFLICT',
        'NONE',
      ],
      [
        'uses full-time metadata for explicit alternatives',
        F,
        U,
        {
          extractedWorkloads: [F, P],
          hasWorkloadAlternatives: true,
        },
        F,
        'COMPATIBLE',
        'BOTH',
      ],
      [
        'uses part-time metadata for explicit alternatives',
        P,
        U,
        {
          extractedWorkloads: [F, P],
          hasWorkloadAlternatives: true,
        },
        P,
        'COMPATIBLE',
        'BOTH',
      ],
      [
        'does not invent workload without metadata',
        undefined,
        U,
        {
          extractedWorkloads: [F, P],
          hasWorkloadAlternatives: true,
        },
        undefined,
        'UNKNOWN',
        'NONE',
      ],
      [
        'preserves contract metadata with workload alternatives',
        C,
        U,
        {
          extractedWorkloads: [F, P],
          hasWorkloadAlternatives: true,
        },
        C,
        'COMPATIBLE',
        'BOTH',
      ],
      [
        'does not hide internal conflict behind metadata',
        F,
        U,
        { hasExtractionConflict: true },
        undefined,
        'CONFLICT',
        'NONE',
      ],
      [
        'preserves internal conflict without metadata',
        undefined,
        U,
        { hasExtractionConflict: true },
        undefined,
        'CONFLICT',
        'NONE',
      ],
      [
        'preserves contract with explicit workload alternatives',
        F,
        C,
        {
          extractedWorkloads: [F, P],
          hasWorkloadAlternatives: true,
        },
        C,
        'COMPATIBLE',
        'BOTH',
      ],
      [
        'restores unambiguous workload from partial evidence',
        undefined,
        U,
        { extractedWorkloads: [F] },
        F,
        'EXTRACTION_ONLY',
        'EXTRACTION',
      ],
    ];

    it.each(cases)(
      '%s',
      (
        _name,
        metadata,
        extracted,
        context,
        expectedValue,
        expectedStatus,
        expectedSource,
      ) => {
        const result = resolveEmploymentType(metadata, extracted, context);

        expect(result.value).toBe(expectedValue);
        expect(result.status).toBe(expectedStatus);
        expect(result.source).toBe(expectedSource);
      },
    );
  });

  describe('Evidence preservation', () => {
    it('preserves original workload evidence without mutation', () => {
      const workloads = Object.freeze([F, P] as const);

      const result = resolveEmploymentType(F, U, {
        extractedWorkloads: workloads,
        hasWorkloadAlternatives: true,
      });

      expect(result.evidence).toEqual({
        metadata: F,
        extracted: U,
        hasExtractionConflict: false,
        extractedWorkloads: [F, P],
        hasWorkloadAlternatives: true,
      });

      expect(workloads).toEqual([F, P]);

      expect(result.evidence.extractedWorkloads).not.toBe(workloads);
    });

    it('does not accept alternatives without both workloads', () => {
      const result = resolveEmploymentType(P, C, {
        extractedWorkloads: [F],
        hasWorkloadAlternatives: true,
      });

      expect(result.value).toBeUndefined();
      expect(result.status).toBe('CONFLICT');

      expect(result.evidence.hasWorkloadAlternatives).toBe(false);
    });
  });
});
