/** Describe whether evidence is missing, compatible or contradictory. */
export type MetadataResolutionStatus =
  | 'AGREEMENT'
  | 'METADATA_ONLY'
  | 'EXTRACTION_ONLY'
  | 'COMPATIBLE'
  | 'UNKNOWN'
  | 'CONFLICT';

/** Origin of the selected value after reconciliation. */
export type MetadataResolutionSource =
  'METADATA' | 'EXTRACTION' | 'BOTH' | 'NONE';

/** Resolved value, provenance and original inputs for downstream explanations. */
export interface MetadataResolutionResult<T> {
  readonly value: T | undefined;

  readonly status: MetadataResolutionStatus;

  readonly source: MetadataResolutionSource;

  readonly evidence: {
    readonly metadata: T | undefined;
    readonly extracted: T | undefined;
  };
}
