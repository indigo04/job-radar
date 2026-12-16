import { WorkFormat } from '../../enums/job.enums.js';

import type { MetadataResolutionResult } from './metadata-resolution.types.js';

/** Attendance and scheduling constraints that limit available workplace options. */
export interface WorkFormatResolutionContext {
  readonly hasExtractionConflict?: boolean;
  readonly hasMandatoryOfficeAttendance?: boolean;
  readonly hasLimitedRemoteSchedule?: boolean;

  readonly availableFormats?: readonly WorkFormat[];
}

/** Resolved arrangement and the evidence used to assess compatibility. */
export interface WorkFormatResolutionResult extends MetadataResolutionResult<WorkFormat> {
  readonly evidence: MetadataResolutionResult<WorkFormat>['evidence'] & {
    readonly hasExtractionConflict: boolean;
    readonly hasMandatoryOfficeAttendance: boolean;
    readonly hasLimitedRemoteSchedule?: boolean;

    readonly availableFormats?: readonly WorkFormat[];
  };
}

/** Reconcile source labels with alternative arrangements and mandatory attendance. */
export function resolveWorkFormat(
  metadata: WorkFormat | undefined,
  extracted: WorkFormat | undefined,
  context: WorkFormatResolutionContext = {},
): WorkFormatResolutionResult {
  const availableFormats = [...new Set(context.availableFormats ?? [])].filter(
    (format) => format !== WorkFormat.UNKNOWN,
  );

  const evidence = {
    metadata,
    extracted,

    hasExtractionConflict: context.hasExtractionConflict ?? false,

    hasMandatoryOfficeAttendance: context.hasMandatoryOfficeAttendance ?? false,

    ...(context.hasLimitedRemoteSchedule
      ? { hasLimitedRemoteSchedule: true }
      : {}),

    ...(availableFormats.length > 0 ? { availableFormats } : {}),
  };

  const metadataValue = metadata === WorkFormat.UNKNOWN ? undefined : metadata;

  const extractedValue =
    extracted === WorkFormat.UNKNOWN ? undefined : extracted;

  // Do not hide contradictory extraction evidence
  // behind a metadata fallback.
  if (evidence.hasExtractionConflict) {
    return {
      value: undefined,
      status: 'CONFLICT',
      source: 'NONE',
      evidence,
    };
  }

  // A limited number of remote days is partial evidence.
  // It does not establish a fully remote position.
  if (context.hasLimitedRemoteSchedule && extractedValue === undefined) {
    if (metadataValue === WorkFormat.HYBRID) {
      return {
        value: WorkFormat.HYBRID,
        status: 'COMPATIBLE',
        source: 'BOTH',
        evidence,
      };
    }

    if (metadataValue === undefined) {
      return {
        value: undefined,
        status: 'UNKNOWN',
        source: 'NONE',
        evidence,
      };
    }

    return {
      value: undefined,
      status: 'CONFLICT',
      source: 'NONE',
      evidence,
    };
  }

  // Remote metadata combined with mandatory office
  // attendance represents a hybrid work arrangement.
  if (
    evidence.hasMandatoryOfficeAttendance &&
    metadataValue === WorkFormat.REMOTE &&
    (extractedValue === undefined ||
      extractedValue === WorkFormat.REMOTE ||
      extractedValue === WorkFormat.HYBRID)
  ) {
    return {
      value: WorkFormat.HYBRID,
      status: 'CONFLICT',

      source: extractedValue === WorkFormat.HYBRID ? 'EXTRACTION' : 'BOTH',

      evidence,
    };
  }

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

  // Metadata and extracted format may represent
  // different explicitly available work arrangements.
  if (
    !evidence.hasMandatoryOfficeAttendance &&
    !context.hasLimitedRemoteSchedule &&
    metadataValue !== undefined &&
    extractedValue !== undefined &&
    availableFormats.length >= 2 &&
    availableFormats.includes(metadataValue) &&
    availableFormats.includes(extractedValue)
  ) {
    return {
      value: extractedValue,
      status: 'COMPATIBLE',
      source: 'BOTH',
      evidence,
    };
  }

  return {
    value: undefined,
    status: 'CONFLICT',
    source: 'NONE',
    evidence,
  };
}
