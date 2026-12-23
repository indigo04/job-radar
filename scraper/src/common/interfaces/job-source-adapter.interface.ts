import type { JobSource } from '../enums/job.enums.js';

import type { NormalizedJob } from '../schemas/normalized-job.schema.js';

/** Keep provider-specific raw data paired with its own normalizer. */
export interface JobSourceAdapter<TRawJob> {
  readonly source: JobSource;

  /** Collect records, optionally skipping IDs whose details are still fresh. */
  fetchJobs(recentExternalIds?: readonly string[]): Promise<TRawJob[]>;

  /**
   * Convert one provider record into the shared vacancy format or throw on invalid
   * input.
   */
  normalizeJob(job: TRawJob): NormalizedJob;
}
