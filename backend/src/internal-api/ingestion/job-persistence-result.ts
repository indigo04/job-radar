/** Partition observed jobs into newly created, updated and unchanged records. */
export interface JobPersistenceResult {
  readonly jobsFound: number;
  readonly jobsCreated: number;
  readonly jobsUpdated: number;
  readonly jobsSkipped: number;
}

/** Include affected external IDs so subsequent skill writes can reconcile counts. */
export interface DetailedJobPersistenceResult {
  readonly counts: JobPersistenceResult;

  readonly createdExternalIds: readonly string[];
  readonly updatedExternalIds: readonly string[];
  /** A subset of updates with a new provider publication date. */
  readonly republishedExternalIds: readonly string[];
}
