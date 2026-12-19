import type { JobSource } from '../common/enums/job.enums.js';

/**
 * Origin of an execution request, used to distinguish local, manual and fallback
 * runs.
 */
export type ScrapeTrigger = 'LOCAL' | 'GITHUB_ACTIONS' | 'MANUAL';

/** Requested providers and the trigger responsible for the run. */
export interface ScrapeOptions {
  readonly sources: readonly JobSource[];
  readonly trigger: ScrapeTrigger;
  /** Only externally scheduled ticks apply a freshness gate before taking leases. */
  readonly minimumAgeMinutes?: number;
}
