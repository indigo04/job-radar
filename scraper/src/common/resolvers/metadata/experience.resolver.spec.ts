import { describe, expect, it } from 'vitest';

import { resolveExperience } from './experience.resolver.js';

import type {
  MetadataResolutionStatus,
  MetadataResolutionSource,
} from './metadata-resolution.types.js';

type ResolutionCase = [
  name: string,
  metadata: number | undefined,
  extracted: number | undefined,
  expectedValue: number | undefined,
  expectedStatus: MetadataResolutionStatus,
  expectedSource: MetadataResolutionSource,
];

describe('Experience Resolver', () => {
  describe('Resolution policy', () => {
    const cases: ResolutionCase[] = [
      [
        'missing both sources',
        undefined,
        undefined,
        undefined,
        'UNKNOWN',
        'NONE',
      ],
      ['metadata only', 2, undefined, 2, 'METADATA_ONLY', 'METADATA'],
      ['extraction only', undefined, 2, 2, 'EXTRACTION_ONLY', 'EXTRACTION'],
      ['matching values', 2, 2, 2, 'AGREEMENT', 'BOTH'],
      ['extracted requirement is higher', 1, 2, 2, 'CONFLICT', 'EXTRACTION'],
      [
        'prefers extraction when metadata requirement is higher',
        2,
        1.5,
        1.5,
        'CONFLICT',
        'EXTRACTION',
      ],
      [
        'both sources explicitly require no experience',
        0,
        0,
        0,
        'AGREEMENT',
        'BOTH',
      ],
      [
        'zero metadata with positive extraction',
        0,
        2,
        2,
        'CONFLICT',
        'EXTRACTION',
      ],
      [
        'explicit no-experience requirement overrides positive metadata',
        0.5,
        0,
        0,
        'CONFLICT',
        'EXTRACTION',
      ],
      ['zero metadata only', 0, undefined, 0, 'METADATA_ONLY', 'METADATA'],
      [
        'zero extraction only',
        undefined,
        0,
        0,
        'EXTRACTION_ONLY',
        'EXTRACTION',
      ],
      ['fractional requirements agreement', 1.5, 1.5, 1.5, 'AGREEMENT', 'BOTH'],
    ];

    it.each(cases)(
      'resolves %s',
      (
        _name,
        metadata,
        extracted,
        expectedValue,
        expectedStatus,
        expectedSource,
      ) => {
        expect(resolveExperience(metadata, extracted)).toEqual({
          value: expectedValue,
          status: expectedStatus,
          source: expectedSource,

          evidence: {
            metadata,
            extracted,
          },
        });
      },
    );
  });

  describe('Invalid values', () => {
    const invalidValues = [
      -1,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ];

    it.each(invalidValues)('rejects invalid metadata value %s', (value) => {
      expect(() => resolveExperience(value, 2)).toThrow(RangeError);
    });

    it.each(invalidValues)('rejects invalid extracted value %s', (value) => {
      expect(() => resolveExperience(2, value)).toThrow(RangeError);
    });
  });
});
