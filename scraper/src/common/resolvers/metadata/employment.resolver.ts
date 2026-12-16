import { EmploymentType } from '../../enums/job.enums.js';

import type {
  MetadataResolutionResult,
  MetadataResolutionStatus,
  MetadataResolutionSource,
} from './metadata-resolution.types.js';

/** Weekly time commitment independent of the form of engagement. */
export type EmploymentWorkload =
  EmploymentType.FULL_TIME | EmploymentType.PART_TIME;

/** Workload choices and conflicts observed alongside an extracted engagement type. */
export interface EmploymentResolutionContext {
  readonly hasExtractionConflict?: boolean;

  readonly extractedWorkloads?: readonly EmploymentWorkload[];

  readonly hasWorkloadAlternatives?: boolean;
}

/** Employment classification with metadata and workload evidence. */
export interface EmploymentResolutionResult extends MetadataResolutionResult<EmploymentType> {
  readonly evidence: MetadataResolutionResult<EmploymentType>['evidence'] & {
    readonly hasExtractionConflict: boolean;

    readonly extractedWorkloads: readonly EmploymentWorkload[];

    readonly hasWorkloadAlternatives: boolean;
  };
}

/** Identify full-time or part-time commitments. */
function isWorkload(
  value: EmploymentType | undefined,
): value is EmploymentWorkload {
  return (
    value === EmploymentType.FULL_TIME || value === EmploymentType.PART_TIME
  );
}

/**
 * Combine compatible engagement and workload signals while recording genuine
 * contradictions.
 */
export function resolveEmploymentType(
  metadata: EmploymentType | undefined,
  extracted: EmploymentType | undefined,
  context: EmploymentResolutionContext = {},
): EmploymentResolutionResult {
  const metadataValue =
    metadata === EmploymentType.UNKNOWN ? undefined : metadata;

  const extractedValue =
    extracted === EmploymentType.UNKNOWN ? undefined : extracted;

  const extractedWorkloads = new Set<EmploymentWorkload>(
    context.extractedWorkloads ?? [],
  );

  if (isWorkload(extractedValue)) {
    extractedWorkloads.add(extractedValue);
  }

  const hasWorkloadAlternatives =
    extractedWorkloads.size === 2 && context.hasWorkloadAlternatives === true;

  const evidence = {
    metadata,
    extracted,

    hasExtractionConflict: context.hasExtractionConflict ?? false,

    extractedWorkloads: [...extractedWorkloads],

    hasWorkloadAlternatives,
  };

  function result(
    value: EmploymentType | undefined,
    status: MetadataResolutionStatus,
    source: MetadataResolutionSource,
  ): EmploymentResolutionResult {
    return {
      value,
      status,
      source,
      evidence,
    };
  }

  // Do not hide internal extraction conflicts.
  if (evidence.hasExtractionConflict) {
    return result(undefined, 'CONFLICT', 'NONE');
  }

  // Multiple workloads without explicit alternatives
  // represent unresolved evidence.
  if (extractedWorkloads.size > 1 && !hasWorkloadAlternatives) {
    return result(undefined, 'CONFLICT', 'NONE');
  }

  // Detect workload conflicts hidden behind
  // CONTRACT or INTERNSHIP extraction.
  if (
    isWorkload(metadataValue) &&
    extractedWorkloads.size > 0 &&
    !extractedWorkloads.has(metadataValue)
  ) {
    return result(undefined, 'CONFLICT', 'NONE');
  }

  // Explicit full-time / part-time alternatives
  // must not be treated as contradictory evidence.
  if (
    hasWorkloadAlternatives &&
    (extractedValue === undefined || isWorkload(extractedValue))
  ) {
    if (metadataValue !== undefined) {
      return result(metadataValue, 'COMPATIBLE', 'BOTH');
    }

    return result(undefined, 'UNKNOWN', 'NONE');
  }

  // Restore an unambiguous workload from partial
  // extraction evidence when necessary.
  const effectiveExtraction =
    extractedValue ??
    (extractedWorkloads.size === 1 ? [...extractedWorkloads][0] : undefined);

  if (metadataValue === undefined && effectiveExtraction === undefined) {
    return result(undefined, 'UNKNOWN', 'NONE');
  }

  if (metadataValue === undefined) {
    return result(effectiveExtraction, 'EXTRACTION_ONLY', 'EXTRACTION');
  }

  if (effectiveExtraction === undefined) {
    return result(metadataValue, 'METADATA_ONLY', 'METADATA');
  }

  if (metadataValue === effectiveExtraction) {
    return result(metadataValue, 'AGREEMENT', 'BOTH');
  }

  const metadataIsWorkload = isWorkload(metadataValue);

  const extractionIsWorkload = isWorkload(effectiveExtraction);

  // A workload can coexist with a more specific
  // employment type.
  if (metadataIsWorkload !== extractionIsWorkload) {
    const specificType = metadataIsWorkload
      ? effectiveExtraction
      : metadataValue;

    return result(specificType, 'COMPATIBLE', 'BOTH');
  }

  // Different workloads or competing specific
  // employment types cannot be projected safely.
  return result(undefined, 'CONFLICT', 'NONE');
}
