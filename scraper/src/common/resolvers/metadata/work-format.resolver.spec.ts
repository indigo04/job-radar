import { describe, expect, it } from 'vitest';

import { WorkFormat } from '../../enums/job.enums.js';

import { resolveWorkFormat } from './work-format.resolver.js';

import type {
  MetadataResolutionStatus,
  MetadataResolutionSource,
} from './metadata-resolution.types.js';

const U = WorkFormat.UNKNOWN;
const R = WorkFormat.REMOTE;
const H = WorkFormat.HYBRID;
const O = WorkFormat.OFFICE;

type ResolutionCase = [
  metadata: WorkFormat | undefined,
  extracted: WorkFormat | undefined,
  expectedValue: WorkFormat | undefined,
  expectedStatus: MetadataResolutionStatus,
  expectedSource: MetadataResolutionSource,
];

describe('WorkFormat Resolver', () => {
  describe('Resolution matrix', () => {
    const cases: ResolutionCase[] = [
      // Missing metadata
      [undefined, undefined, undefined, 'UNKNOWN', 'NONE'],
      [undefined, U, undefined, 'UNKNOWN', 'NONE'],
      [undefined, R, R, 'EXTRACTION_ONLY', 'EXTRACTION'],
      [undefined, H, H, 'EXTRACTION_ONLY', 'EXTRACTION'],
      [undefined, O, O, 'EXTRACTION_ONLY', 'EXTRACTION'],

      // Unknown metadata
      [U, undefined, undefined, 'UNKNOWN', 'NONE'],
      [U, U, undefined, 'UNKNOWN', 'NONE'],
      [U, R, R, 'EXTRACTION_ONLY', 'EXTRACTION'],
      [U, H, H, 'EXTRACTION_ONLY', 'EXTRACTION'],
      [U, O, O, 'EXTRACTION_ONLY', 'EXTRACTION'],

      // Remote metadata
      [R, undefined, R, 'METADATA_ONLY', 'METADATA'],
      [R, U, R, 'METADATA_ONLY', 'METADATA'],
      [R, R, R, 'AGREEMENT', 'BOTH'],
      [R, H, undefined, 'CONFLICT', 'NONE'],
      [R, O, undefined, 'CONFLICT', 'NONE'],

      // Hybrid metadata
      [H, undefined, H, 'METADATA_ONLY', 'METADATA'],
      [H, U, H, 'METADATA_ONLY', 'METADATA'],
      [H, R, undefined, 'CONFLICT', 'NONE'],
      [H, H, H, 'AGREEMENT', 'BOTH'],
      [H, O, undefined, 'CONFLICT', 'NONE'],

      // Office metadata
      [O, undefined, O, 'METADATA_ONLY', 'METADATA'],
      [O, U, O, 'METADATA_ONLY', 'METADATA'],
      [O, R, undefined, 'CONFLICT', 'NONE'],
      [O, H, undefined, 'CONFLICT', 'NONE'],
      [O, O, O, 'AGREEMENT', 'BOTH'],
    ];

    it.each(cases)(
      'resolves metadata=%s and extracted=%s',
      (metadata, extracted, expectedValue, expectedStatus, expectedSource) => {
        expect(resolveWorkFormat(metadata, extracted)).toEqual({
          value: expectedValue,
          status: expectedStatus,
          source: expectedSource,
          evidence: {
            metadata,
            extracted,
            hasExtractionConflict: false,
            hasMandatoryOfficeAttendance: false,
          },
        });
      },
    );
  });

  describe('Internal extraction conflicts', () => {
    it.each([
      [R, U],
      [undefined, U],
      [R, R],
    ])(
      'preserves extraction conflict for metadata=%s and extracted=%s',
      (metadata, extracted) => {
        expect(
          resolveWorkFormat(metadata, extracted, {
            hasExtractionConflict: true,
          }),
        ).toEqual({
          value: undefined,
          status: 'CONFLICT',
          source: 'NONE',
          evidence: {
            metadata,
            extracted,
            hasExtractionConflict: true,
            hasMandatoryOfficeAttendance: false,
          },
        });
      },
    );

    it('does not resolve contradictory extraction using attendance alone', () => {
      const result = resolveWorkFormat(R, U, {
        hasExtractionConflict: true,
        hasMandatoryOfficeAttendance: true,
      });

      expect(result.value).toBeUndefined();
      expect(result.status).toBe('CONFLICT');
      expect(result.source).toBe('NONE');
    });
  });

  describe('Mandatory office attendance', () => {
    it('combines remote metadata with partial attendance evidence', () => {
      expect(
        resolveWorkFormat(R, U, {
          hasMandatoryOfficeAttendance: true,
        }),
      ).toEqual({
        value: H,
        status: 'CONFLICT',
        source: 'BOTH',
        evidence: {
          metadata: R,
          extracted: U,
          hasExtractionConflict: false,
          hasMandatoryOfficeAttendance: true,
        },
      });
    });

    it('prefers confirmed hybrid extraction over remote metadata', () => {
      const result = resolveWorkFormat(R, H, {
        hasMandatoryOfficeAttendance: true,
      });

      expect(result.value).toBe(H);
      expect(result.status).toBe('CONFLICT');
      expect(result.source).toBe('EXTRACTION');
    });

    it('does not infer a format from attendance alone', () => {
      const result = resolveWorkFormat(undefined, U, {
        hasMandatoryOfficeAttendance: true,
      });

      expect(result.value).toBeUndefined();
      expect(result.status).toBe('UNKNOWN');
      expect(result.source).toBe('NONE');
    });

    it('does not infer hybrid from conflicting remote and office formats', () => {
      const result = resolveWorkFormat(R, O, {
        hasMandatoryOfficeAttendance: true,
      });

      expect(result.value).toBeUndefined();
      expect(result.status).toBe('CONFLICT');
      expect(result.source).toBe('NONE');
    });

    it('preserves hybrid metadata with attendance evidence', () => {
      const result = resolveWorkFormat(H, U, {
        hasMandatoryOfficeAttendance: true,
      });

      expect(result.value).toBe(H);
      expect(result.status).toBe('METADATA_ONLY');
      expect(result.source).toBe('METADATA');
    });

    it('preserves office metadata with attendance evidence', () => {
      const result = resolveWorkFormat(O, U, {
        hasMandatoryOfficeAttendance: true,
      });

      expect(result.value).toBe(O);
      expect(result.status).toBe('METADATA_ONLY');
      expect(result.source).toBe('METADATA');
    });

    it('handles remote values with mandatory attendance evidence', () => {
      const result = resolveWorkFormat(R, R, {
        hasMandatoryOfficeAttendance: true,
      });

      expect(result.value).toBe(H);
      expect(result.status).toBe('CONFLICT');
      expect(result.source).toBe('BOTH');
    });
  });

  describe('Limited remote schedule evidence', () => {
    it('combines hybrid metadata with limited remote evidence', () => {
      const result = resolveWorkFormat(H, U, {
        hasLimitedRemoteSchedule: true,
      });

      expect(result.value).toBe(H);
      expect(result.status).toBe('COMPATIBLE');
      expect(result.source).toBe('BOTH');
      expect(result.evidence.hasLimitedRemoteSchedule).toBe(true);
    });

    it.each([R, O])('does not blindly accept metadata %s', (metadata) => {
      const result = resolveWorkFormat(metadata, U, {
        hasLimitedRemoteSchedule: true,
      });

      expect(result.value).toBeUndefined();
      expect(result.status).toBe('CONFLICT');
      expect(result.source).toBe('NONE');
    });

    it('does not infer hybrid without supporting metadata', () => {
      const result = resolveWorkFormat(undefined, U, {
        hasLimitedRemoteSchedule: true,
      });

      expect(result.value).toBeUndefined();
      expect(result.status).toBe('UNKNOWN');
      expect(result.source).toBe('NONE');
    });

    it('preserves internal extraction conflicts', () => {
      const result = resolveWorkFormat(H, U, {
        hasExtractionConflict: true,
        hasLimitedRemoteSchedule: true,
      });

      expect(result.value).toBeUndefined();
      expect(result.status).toBe('CONFLICT');
      expect(result.source).toBe('NONE');
    });
  });

  describe('Explicit alternative compatibility', () => {
    it.each([
      [H, R, [R, H], R],
      [O, R, [R, O], R],
      [H, R, [R, H, O], R],
      [O, H, [H, O], H],
    ] as const)(
      'resolves metadata=%s and extracted=%s',
      (metadata, extracted, availableFormats, expected) => {
        const result = resolveWorkFormat(metadata, extracted, {
          availableFormats,
        });

        expect(result.value).toBe(expected);
        expect(result.status).toBe('COMPATIBLE');
        expect(result.source).toBe('BOTH');

        expect(result.evidence.availableFormats).toEqual(availableFormats);
      },
    );

    it('does not infer hybrid from remote or office choices', () => {
      const result = resolveWorkFormat(H, R, {
        availableFormats: [R, O],
      });

      expect(result.value).toBeUndefined();
      expect(result.status).toBe('CONFLICT');
    });

    it('preserves internal conflicts despite available alternatives', () => {
      const result = resolveWorkFormat(H, R, {
        availableFormats: [R, H],
        hasExtractionConflict: true,
      });

      expect(result.value).toBeUndefined();
      expect(result.status).toBe('CONFLICT');
    });
  });
});
