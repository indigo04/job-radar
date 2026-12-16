import { describe, expect, it } from 'vitest';

import { JobCategory } from '../../enums/job.enums.js';

import { resolveCategory } from './category.resolver.js';

import type {
  MetadataResolutionStatus,
  MetadataResolutionSource,
} from './metadata-resolution.types.js';

const FE = JobCategory.FRONTEND;
const BE = JobCategory.BACKEND;
const FS = JobCategory.FULLSTACK;
const BC = JobCategory.BLOCKCHAIN;
const O = JobCategory.OTHER;

type ResolutionCase = [
  name: string,
  metadata: readonly JobCategory[],
  title: JobCategory | undefined,
  description: JobCategory | undefined,
  expectedValue: JobCategory | undefined,
  expectedStatus: MetadataResolutionStatus,
  expectedSource: MetadataResolutionSource,
];

describe('Category Resolver', () => {
  describe('Resolution policy', () => {
    const cases: ResolutionCase[] = [
      [
        'returns unknown without evidence',
        [],
        undefined,
        undefined,
        undefined,
        'UNKNOWN',
        'NONE',
      ],
      [
        'uses single metadata category',
        [BE],
        undefined,
        undefined,
        BE,
        'METADATA_ONLY',
        'METADATA',
      ],
      [
        'deduplicates equivalent metadata',
        [BE, BE],
        undefined,
        undefined,
        BE,
        'METADATA_ONLY',
        'METADATA',
      ],
      [
        'preserves explicit OTHER metadata',
        [O],
        undefined,
        undefined,
        O,
        'METADATA_ONLY',
        'METADATA',
      ],
      [
        'uses title without metadata',
        [],
        FE,
        undefined,
        FE,
        'EXTRACTION_ONLY',
        'EXTRACTION',
      ],
      [
        'uses description without metadata',
        [],
        undefined,
        FS,
        FS,
        'EXTRACTION_ONLY',
        'EXTRACTION',
      ],
      [
        'preserves explicit OTHER title',
        [],
        O,
        undefined,
        O,
        'EXTRACTION_ONLY',
        'EXTRACTION',
      ],
      [
        'detects title and metadata agreement',
        [FE],
        FE,
        undefined,
        FE,
        'AGREEMENT',
        'BOTH',
      ],
      [
        'detects description and metadata agreement',
        [FS],
        undefined,
        FS,
        FS,
        'AGREEMENT',
        'BOTH',
      ],
      [
        'prioritizes fullstack title over backend metadata',
        [BE],
        FS,
        undefined,
        FS,
        'CONFLICT',
        'EXTRACTION',
      ],
      [
        'prioritizes fullstack description over frontend metadata',
        [FE],
        undefined,
        FS,
        FS,
        'CONFLICT',
        'EXTRACTION',
      ],
      [
        'does not override explicit title exclusion',
        [BC],
        O,
        undefined,
        O,
        'CONFLICT',
        'EXTRACTION',
      ],
      [
        'prioritizes title over description',
        [],
        FE,
        FS,
        FE,
        'EXTRACTION_ONLY',
        'EXTRACTION',
      ],
      [
        'compares metadata with prioritized title',
        [FE],
        FE,
        FS,
        FE,
        'AGREEMENT',
        'BOTH',
      ],
      [
        'does not infer fullstack from ambiguous metadata',
        [FE, BE],
        undefined,
        undefined,
        undefined,
        'CONFLICT',
        'NONE',
      ],
      [
        'uses title matching one ambiguous candidate',
        [FE, BE],
        FE,
        undefined,
        FE,
        'CONFLICT',
        'EXTRACTION',
      ],
      [
        'uses title outside ambiguous metadata candidates',
        [FE, BE],
        BC,
        undefined,
        BC,
        'CONFLICT',
        'EXTRACTION',
      ],
      [
        'uses description despite ambiguous metadata',
        [FE, BE],
        undefined,
        FS,
        FS,
        'CONFLICT',
        'EXTRACTION',
      ],
      [
        'recognizes agreement after deduplication',
        [BE, BE],
        BE,
        undefined,
        BE,
        'AGREEMENT',
        'BOTH',
      ],
      [
        'preserves title exclusion over description',
        [],
        O,
        FS,
        O,
        'EXTRACTION_ONLY',
        'EXTRACTION',
      ],
    ];

    it.each(cases)(
      '%s',
      (
        _name,
        metadata,
        title,
        description,
        expectedValue,
        expectedStatus,
        expectedSource,
      ) => {
        const result = resolveCategory(metadata, title, description);

        expect(result.value).toBe(expectedValue);

        expect(result.status).toBe(expectedStatus);

        expect(result.source).toBe(expectedSource);
      },
    );
  });

  describe('Evidence preservation', () => {
    it('preserves title and metadata evidence', () => {
      const result = resolveCategory([BE], FS);

      expect(result.evidence).toEqual({
        metadata: BE,
        extracted: FS,

        metadataCandidates: [BE],

        hasAmbiguousMetadata: false,

        titleCategory: FS,
        descriptionCategory: undefined,

        extractionSource: 'TITLE',
      });
    });

    it('preserves ambiguous candidates without mutation', () => {
      const candidates = Object.freeze([FE, BE, FE] as const);

      const result = resolveCategory(candidates, undefined, FS);

      expect(result.evidence).toEqual({
        metadata: undefined,
        extracted: FS,

        metadataCandidates: [FE, BE],

        hasAmbiguousMetadata: true,

        titleCategory: undefined,
        descriptionCategory: FS,

        extractionSource: 'DESCRIPTION',
      });

      expect(candidates).toEqual([FE, BE, FE]);

      expect(result.evidence.metadataCandidates).not.toBe(candidates);
    });

    it('distinguishes missing evidence from explicit OTHER', () => {
      const missing = resolveCategory([], undefined);

      const excluded = resolveCategory([], O);

      expect(missing.value).toBeUndefined();

      expect(missing.status).toBe('UNKNOWN');

      expect(missing.evidence.extractionSource).toBe('NONE');

      expect(excluded.value).toBe(O);

      expect(excluded.status).toBe('EXTRACTION_ONLY');

      expect(excluded.evidence.extractionSource).toBe('TITLE');
    });
  });
});
