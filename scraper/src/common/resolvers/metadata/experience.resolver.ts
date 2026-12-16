import type { MetadataResolutionResult } from './metadata-resolution.types.js';

/** Reject negative or nonfinite experience before comparing values. */
function validateExperience(
  value: number | undefined,
  source: 'metadata' | 'extracted',
): void {
  if (value === undefined) {
    return;
  }

  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`Invalid ${source} experience: ${value}`);
  }
}

/** Prefer explicit text on disagreement and retain both observations in years. */
export function resolveExperience(
  metadata: number | undefined,
  extracted: number | undefined,
): MetadataResolutionResult<number> {
  validateExperience(metadata, 'metadata');
  validateExperience(extracted, 'extracted');

  const evidence = {
    metadata,
    extracted,
  };

  if (metadata === undefined && extracted === undefined) {
    return {
      value: undefined,
      status: 'UNKNOWN',
      source: 'NONE',
      evidence,
    };
  }

  if (metadata === undefined) {
    return {
      value: extracted,
      status: 'EXTRACTION_ONLY',
      source: 'EXTRACTION',
      evidence,
    };
  }

  if (extracted === undefined) {
    return {
      value: metadata,
      status: 'METADATA_ONLY',
      source: 'METADATA',
      evidence,
    };
  }

  if (metadata === extracted) {
    return {
      value: metadata,
      status: 'AGREEMENT',
      source: 'BOTH',
      evidence,
    };
  }

  return {
    value: extracted,
    status: 'CONFLICT',
    source: 'EXTRACTION',
    evidence,
  };
}
