import { Seniority } from '../../enums/job.enums.js';
import { SENIORITY_ORDER } from '../../normalizers/seniority.normalizer.js';

/** Classify the evidence as resolved, absent or contradictory. */
export type SeniorityResolutionStatus = 'RESOLVED' | 'UNKNOWN' | 'CONFLICT';

/** Identify whether the selected levels came from the title or description. */
export type SeniorityResolutionSource = 'TITLE' | 'DESCRIPTION' | 'NONE';

/** Distinguish disagreements within the description from conflicts with the title. */
export type SeniorityConflict =
  'DESCRIPTION_DISAGREEMENT' | 'TITLE_DESCRIPTION_DISAGREEMENT';

/** Supported levels, selected seniority and evidence of disagreement. */
export interface SeniorityExtractionResult {
  readonly seniority: Seniority;
  readonly levels: readonly Seniority[];

  readonly status: SeniorityResolutionStatus;
  readonly source: SeniorityResolutionSource;

  readonly conflicts: readonly SeniorityConflict[];

  readonly evidence: {
    readonly titleLevels: readonly Seniority[];

    readonly descriptionCandidates: readonly (readonly Seniority[])[];

    readonly descriptionConsensus: readonly Seniority[];
  };
}

/** Remove duplicates and unsupported levels while preserving career progression. */
function normalizeLevels(levels: readonly Seniority[]): Seniority[] {
  const uniqueLevels = new Set(levels);

  return SENIORITY_ORDER.filter((level) => uniqueLevels.has(level));
}

/** Keep only levels supported by every description candidate. */
function intersectLevels(
  candidates: readonly (readonly Seniority[])[],
): Seniority[] {
  const [first, ...remaining] = candidates;

  if (!first) {
    return [];
  }

  return remaining.reduce<Seniority[]>(
    (levels, candidate) => levels.filter((level) => candidate.includes(level)),
    [...first],
  );
}

/**
 * Prefer title levels, otherwise use description consensus and record any
 * disagreement.
 */
export function resolveSeniority(
  rawTitleLevels: readonly Seniority[],
  rawDescriptionCandidates: readonly (readonly Seniority[])[],
): SeniorityExtractionResult {
  const titleLevels = normalizeLevels(rawTitleLevels);

  const descriptionCandidates = rawDescriptionCandidates
    .map(normalizeLevels)
    .filter((levels) => levels.length > 0);

  const descriptionConsensus = intersectLevels(descriptionCandidates);

  const conflicts: SeniorityConflict[] = [];

  const hasDescriptionConflict =
    descriptionCandidates.length > 0 && descriptionConsensus.length === 0;

  if (hasDescriptionConflict) {
    conflicts.push('DESCRIPTION_DISAGREEMENT');
  }

  const hasTitleDescriptionConflict =
    titleLevels.length > 0 &&
    descriptionConsensus.length > 0 &&
    !titleLevels.some((level) => descriptionConsensus.includes(level));

  if (hasTitleDescriptionConflict) {
    conflicts.push('TITLE_DESCRIPTION_DISAGREEMENT');
  }

  const levels = titleLevels.length > 0 ? titleLevels : descriptionConsensus;

  const source: SeniorityResolutionSource =
    titleLevels.length > 0
      ? 'TITLE'
      : descriptionCandidates.length > 0
        ? 'DESCRIPTION'
        : 'NONE';

  const status: SeniorityResolutionStatus =
    conflicts.length > 0
      ? 'CONFLICT'
      : levels.length > 0
        ? 'RESOLVED'
        : 'UNKNOWN';

  return {
    seniority: levels.at(-1) ?? Seniority.UNKNOWN,

    levels,
    status,
    source,
    conflicts,

    evidence: {
      titleLevels,
      descriptionCandidates,
      descriptionConsensus,
    },
  };
}
