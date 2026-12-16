import { describe, expect, it } from 'vitest';

import { Seniority } from '../../enums/job.enums.js';

import {
  resolveSeniority,
  type SeniorityConflict,
  type SeniorityResolutionSource,
  type SeniorityResolutionStatus,
} from './seniority-conflict.js';

const { JUNIOR, STRONG_JUNIOR, MIDDLE, SENIOR, UNKNOWN } = Seniority;

type ResolutionCase = [
  name: string,
  titleLevels: Seniority[],
  descriptionCandidates: Seniority[][],
  expectedLevels: Seniority[],
  expectedStatus: SeniorityResolutionStatus,
  expectedSource: SeniorityResolutionSource,
  expectedConflicts: SeniorityConflict[],
];

describe('Seniority Conflict Resolver', () => {
  describe('Resolution policy', () => {
    const cases: ResolutionCase[] = [
      ['title only', [JUNIOR], [], [JUNIOR], 'RESOLVED', 'TITLE', []],
      [
        'description only',
        [],
        [[MIDDLE]],
        [MIDDLE],
        'RESOLVED',
        'DESCRIPTION',
        [],
      ],
      ['missing information', [], [], [], 'UNKNOWN', 'NONE', []],
      [
        'matching title and description',
        [JUNIOR],
        [[JUNIOR]],
        [JUNIOR],
        'RESOLVED',
        'TITLE',
        [],
      ],
      [
        'conflicting title and description',
        [JUNIOR],
        [[SENIOR]],
        [JUNIOR],
        'CONFLICT',
        'TITLE',
        ['TITLE_DESCRIPTION_DISAGREEMENT'],
      ],
      [
        'description narrows title alternatives',
        [JUNIOR, MIDDLE],
        [[MIDDLE]],
        [JUNIOR, MIDDLE],
        'RESOLVED',
        'TITLE',
        [],
      ],
      [
        'description candidates intersection',
        [],
        [[JUNIOR, MIDDLE], [MIDDLE]],
        [MIDDLE],
        'RESOLVED',
        'DESCRIPTION',
        [],
      ],
      [
        'conflicting description candidates',
        [],
        [[JUNIOR], [SENIOR]],
        [],
        'CONFLICT',
        'DESCRIPTION',
        ['DESCRIPTION_DISAGREEMENT'],
      ],
      [
        'title with conflicting description candidates',
        [JUNIOR],
        [[JUNIOR], [SENIOR]],
        [JUNIOR],
        'CONFLICT',
        'TITLE',
        ['DESCRIPTION_DISAGREEMENT'],
      ],
      [
        'disjoint title and description alternatives',
        [JUNIOR, STRONG_JUNIOR],
        [[MIDDLE, SENIOR]],
        [JUNIOR, STRONG_JUNIOR],
        'CONFLICT',
        'TITLE',
        ['TITLE_DESCRIPTION_DISAGREEMENT'],
      ],
      [
        'partially overlapping description alternatives',
        [],
        [
          [JUNIOR, STRONG_JUNIOR, MIDDLE],
          [STRONG_JUNIOR, MIDDLE, SENIOR],
        ],
        [STRONG_JUNIOR, MIDDLE],
        'RESOLVED',
        'DESCRIPTION',
        [],
      ],
      [
        'repeated matching description candidates',
        [],
        [[JUNIOR], [JUNIOR]],
        [JUNIOR],
        'RESOLVED',
        'DESCRIPTION',
        [],
      ],
    ];

    it.each(cases)(
      'resolves %s',
      (
        _name,
        titleLevels,
        descriptionCandidates,
        expectedLevels,
        expectedStatus,
        expectedSource,
        expectedConflicts,
      ) => {
        const result = resolveSeniority(titleLevels, descriptionCandidates);

        expect(result.levels).toEqual(expectedLevels);

        expect(result.seniority).toBe(expectedLevels.at(-1) ?? UNKNOWN);

        expect(result.status).toBe(expectedStatus);

        expect(result.source).toBe(expectedSource);

        expect(result.conflicts).toEqual(expectedConflicts);
      },
    );
  });

  describe('Evidence integrity', () => {
    it('preserves independent evidence and description consensus', () => {
      const result = resolveSeniority(
        [JUNIOR, MIDDLE],
        [[JUNIOR, MIDDLE], [MIDDLE]],
      );

      expect(result.evidence).toEqual({
        titleLevels: [JUNIOR, MIDDLE],

        descriptionCandidates: [[JUNIOR, MIDDLE], [MIDDLE]],

        descriptionConsensus: [MIDDLE],
      });
    });

    it('normalizes ordering, duplicates and unknown levels', () => {
      const result = resolveSeniority(
        [MIDDLE, UNKNOWN, JUNIOR, MIDDLE],
        [[UNKNOWN], [], [MIDDLE, JUNIOR, JUNIOR]],
      );

      expect(result).toEqual({
        seniority: MIDDLE,
        levels: [JUNIOR, MIDDLE],
        status: 'RESOLVED',
        source: 'TITLE',
        conflicts: [],

        evidence: {
          titleLevels: [JUNIOR, MIDDLE],

          descriptionCandidates: [[JUNIOR, MIDDLE]],

          descriptionConsensus: [JUNIOR, MIDDLE],
        },
      });
    });

    it('does not mutate input arrays', () => {
      const titleLevels = Object.freeze([MIDDLE, JUNIOR]);

      const descriptionCandidates = Object.freeze([
        Object.freeze([MIDDLE]),
        Object.freeze([MIDDLE, JUNIOR]),
      ]);

      const result = resolveSeniority(titleLevels, descriptionCandidates);

      expect(result.levels).toEqual([JUNIOR, MIDDLE]);

      expect(titleLevels).toEqual([MIDDLE, JUNIOR]);

      expect(descriptionCandidates).toEqual([[MIDDLE], [MIDDLE, JUNIOR]]);
    });
  });
});
