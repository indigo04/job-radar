import { describe, expect, it } from 'vitest';

import { EnglishLevel } from '../../enums/job.enums.js';

import { resolveEnglishLevel } from './english.resolver.js';

import type {
  MetadataResolutionStatus,
  MetadataResolutionSource,
} from './metadata-resolution.types.js';

type ResolutionCase = [
  name: string,
  metadata: EnglishLevel | undefined,
  extracted: EnglishLevel | undefined,
  expectedValue: EnglishLevel | undefined,
  expectedStatus: MetadataResolutionStatus,
  expectedSource: MetadataResolutionSource,
];

describe('English Resolver', () => {
  const cases: ResolutionCase[] = [
    [
      'both sources missing',
      undefined,
      undefined,
      undefined,
      'UNKNOWN',
      'NONE',
    ],
    [
      'both sources unknown',
      EnglishLevel.UNKNOWN,
      EnglishLevel.UNKNOWN,
      undefined,
      'UNKNOWN',
      'NONE',
    ],
    [
      'missing metadata and unknown extraction',
      undefined,
      EnglishLevel.UNKNOWN,
      undefined,
      'UNKNOWN',
      'NONE',
    ],
    [
      'unknown metadata and missing extraction',
      EnglishLevel.UNKNOWN,
      undefined,
      undefined,
      'UNKNOWN',
      'NONE',
    ],
    [
      'metadata only',
      EnglishLevel.B1,
      undefined,
      EnglishLevel.B1,
      'METADATA_ONLY',
      'METADATA',
    ],
    [
      'extraction only',
      undefined,
      EnglishLevel.B2,
      EnglishLevel.B2,
      'EXTRACTION_ONLY',
      'EXTRACTION',
    ],
    [
      'falls back to metadata when extraction is unknown',
      EnglishLevel.B2,
      EnglishLevel.UNKNOWN,
      EnglishLevel.B2,
      'METADATA_ONLY',
      'METADATA',
    ],
    [
      'uses extraction when metadata is unknown',
      EnglishLevel.UNKNOWN,
      EnglishLevel.B1,
      EnglishLevel.B1,
      'EXTRACTION_ONLY',
      'EXTRACTION',
    ],
    [
      'matching English levels',
      EnglishLevel.B2,
      EnglishLevel.B2,
      EnglishLevel.B2,
      'AGREEMENT',
      'BOTH',
    ],
    [
      'prefers higher extracted requirement',
      EnglishLevel.B1,
      EnglishLevel.B2,
      EnglishLevel.B2,
      'CONFLICT',
      'EXTRACTION',
    ],
    [
      'prefers lower extracted requirement',
      EnglishLevel.B2,
      EnglishLevel.B1,
      EnglishLevel.B1,
      'CONFLICT',
      'EXTRACTION',
    ],
    [
      'both sources explicitly require no English',
      EnglishLevel.NONE,
      EnglishLevel.NONE,
      EnglishLevel.NONE,
      'AGREEMENT',
      'BOTH',
    ],
    [
      'preserves explicit absence from metadata',
      EnglishLevel.NONE,
      EnglishLevel.UNKNOWN,
      EnglishLevel.NONE,
      'METADATA_ONLY',
      'METADATA',
    ],
    [
      'preserves explicit absence from extraction',
      EnglishLevel.UNKNOWN,
      EnglishLevel.NONE,
      EnglishLevel.NONE,
      'EXTRACTION_ONLY',
      'EXTRACTION',
    ],
    [
      'explicit absence overrides metadata requirement',
      EnglishLevel.B2,
      EnglishLevel.NONE,
      EnglishLevel.NONE,
      'CONFLICT',
      'EXTRACTION',
    ],
    [
      'explicit requirement overrides metadata absence',
      EnglishLevel.NONE,
      EnglishLevel.B1,
      EnglishLevel.B1,
      'CONFLICT',
      'EXTRACTION',
    ],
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
      expect(resolveEnglishLevel(metadata, extracted)).toEqual({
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

  describe('CEFR levels', () => {
    const levels = [
      EnglishLevel.A1,
      EnglishLevel.A2,
      EnglishLevel.B1,
      EnglishLevel.B2,
      EnglishLevel.C1,
      EnglishLevel.C2,
    ];

    it.each(levels)('preserves matching level %s', (level) => {
      expect(resolveEnglishLevel(level, level)).toEqual({
        value: level,
        status: 'AGREEMENT',
        source: 'BOTH',
        evidence: {
          metadata: level,
          extracted: level,
        },
      });
    });
  });
});
