import { EnglishLevel } from '../../enums/job.enums.js';

import type { MetadataResolutionResult } from './metadata-resolution.types.js';

/**
 * Treat UNKNOWN as missing, keep NONE explicit and prefer extracted requirements on
 * disagreement.
 */
export function resolveEnglishLevel(
  metadata: EnglishLevel | undefined,
  extracted: EnglishLevel | undefined,
): MetadataResolutionResult<EnglishLevel> {
  const evidence = {
    metadata,
    extracted,
  };

  const metadataValue =
    metadata === EnglishLevel.UNKNOWN ? undefined : metadata;

  const extractedValue =
    extracted === EnglishLevel.UNKNOWN ? undefined : extracted;

  if (metadataValue === undefined && extractedValue === undefined) {
    return {
      value: undefined,
      status: 'UNKNOWN',
      source: 'NONE',
      evidence,
    };
  }

  if (metadataValue === undefined) {
    return {
      value: extractedValue,
      status: 'EXTRACTION_ONLY',
      source: 'EXTRACTION',
      evidence,
    };
  }

  if (extractedValue === undefined) {
    return {
      value: metadataValue,
      status: 'METADATA_ONLY',
      source: 'METADATA',
      evidence,
    };
  }

  if (metadataValue === extractedValue) {
    return {
      value: metadataValue,
      status: 'AGREEMENT',
      source: 'BOTH',
      evidence,
    };
  }

  return {
    value: extractedValue,
    status: 'CONFLICT',
    source: 'EXTRACTION',
    evidence,
  };
}
