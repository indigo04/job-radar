import { JobCategory } from '../../enums/job.enums.js';

import type {
  MetadataResolutionResult,
  MetadataResolutionStatus,
  MetadataResolutionSource,
} from './metadata-resolution.types.js';

/** Identify the text field that supplied a category candidate. */
export type CategoryExtractionSource = 'TITLE' | 'DESCRIPTION' | 'NONE';

/** Chosen category and supporting evidence from source labels and extracted text. */
export interface CategoryResolutionResult extends MetadataResolutionResult<JobCategory> {
  readonly evidence: MetadataResolutionResult<JobCategory>['evidence'] & {
    readonly metadataCandidates: readonly JobCategory[];

    readonly hasAmbiguousMetadata: boolean;

    readonly titleCategory: JobCategory | undefined;

    readonly descriptionCategory: JobCategory | undefined;

    readonly extractionSource: CategoryExtractionSource;
  };
}

/**
 * Resolve category evidence and expose disagreement rather than silently dropping
 * conflicting signals.
 */
export function resolveCategory(
  metadataCandidates: readonly JobCategory[],
  titleCategory: JobCategory | undefined,
  descriptionCategory?: JobCategory,
): CategoryResolutionResult {
  const candidates = [...new Set(metadataCandidates)];

  const hasAmbiguousMetadata = candidates.length > 1;

  const metadata = candidates.length === 1 ? candidates[0] : undefined;

  const extracted = titleCategory ?? descriptionCategory;

  const extractionSource: CategoryExtractionSource =
    titleCategory !== undefined
      ? 'TITLE'
      : descriptionCategory !== undefined
        ? 'DESCRIPTION'
        : 'NONE';

  const evidence = {
    metadata,
    extracted,

    metadataCandidates: candidates,

    hasAmbiguousMetadata,

    titleCategory,
    descriptionCategory,

    extractionSource,
  };

  function result(
    value: JobCategory | undefined,
    status: MetadataResolutionStatus,
    source: MetadataResolutionSource,
  ): CategoryResolutionResult {
    return {
      value,
      status,
      source,
      evidence,
    };
  }

  // Multiple metadata categories cannot provide
  // an unambiguous fallback.
  if (hasAmbiguousMetadata) {
    if (extracted !== undefined) {
      return result(extracted, 'CONFLICT', 'EXTRACTION');
    }

    return result(undefined, 'CONFLICT', 'NONE');
  }

  if (metadata === undefined && extracted === undefined) {
    return result(undefined, 'UNKNOWN', 'NONE');
  }

  if (metadata === undefined) {
    return result(extracted, 'EXTRACTION_ONLY', 'EXTRACTION');
  }

  if (extracted === undefined) {
    return result(metadata, 'METADATA_ONLY', 'METADATA');
  }

  if (metadata === extracted) {
    return result(extracted, 'AGREEMENT', 'BOTH');
  }

  // Explicit role evidence takes priority
  // over platform categorization.
  return result(extracted, 'CONFLICT', 'EXTRACTION');
}
